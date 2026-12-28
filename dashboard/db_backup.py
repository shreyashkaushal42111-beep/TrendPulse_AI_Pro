"""Encrypted logical PostgreSQL backups, kept outside the application schema."""

import base64
import io
import json
import os
import re
import zipfile

import pyrage

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.apps import apps
from django.conf import settings
from django.db import connection, transaction
from django.utils import timezone

VAULT = "trendpulse_vault"
INTERVAL = 6 * 3600
MIB = 1024 * 1024
MAX_ARCHIVE = 16 * MIB
MAX_RAW = 96 * MIB
MAX_STORED = 96 * MIB
IMPORTANT = ("auth_user", "accounts_workspace", "accounts_researchbrief", "accounts_workspace_watchlist")
TYPES = re.compile(r"(?:smallint|integer|bigint|boolean|text|jsonb?|date|bytea|inet|uuid|real|double precision|"
                   r"character varying\(\d+\)|numeric(?:\(\d+,\d+\))?|timestamp (?:with|without) time zone)")


class BackupError(Exception):
    """A safe, fixed error message for the operator."""


def cipher():
    secret = os.environ.get("TRENDPULSE_BACKUP_KEY") or settings.SECRET_KEY
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=None,
               info=b"trendpulse/postgres-backup/v1").derive(secret.encode())
    return Fernet(base64.urlsafe_b64encode(key))


def ident(name):
    if not re.fullmatch(r"[a-z_][a-z0-9_]{0,62}", name):
        raise BackupError("Unexpected database identifier.")
    return connection.ops.quote_name(name)


def app_tables():
    # A restore must not bring back old login sessions or revoked OAuth grants.
    return sorted({"django_migrations"} | {
        m._meta.db_table for m in apps.get_models(include_auto_created=True)
        if m._meta.managed and not m._meta.proxy
        and m._meta.db_table not in ("django_session", "dashboard_youtubeconnection")
    })


def begin(cur):
    if connection.vendor != "postgresql":
        raise BackupError("Backups require PostgreSQL.")
    cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
    cur.execute("SET LOCAL lock_timeout = '4s'")
    cur.execute("SET LOCAL statement_timeout = '45s'")
    cur.execute("SELECT pg_try_advisory_xact_lock(84620213)")
    if not cur.fetchone()[0]:
        raise BackupError("Another backup operation is active.")
    cur.execute(f"CREATE SCHEMA IF NOT EXISTS {VAULT}")
    cur.execute(f"REVOKE ALL ON SCHEMA {VAULT} FROM PUBLIC")
    cur.execute(f"""CREATE TABLE IF NOT EXISTS {VAULT}.snapshots (
                    slot bigint PRIMARY KEY, created timestamptz NOT NULL, payload bytea NOT NULL)""")


def columns(cur, table):
    cur.execute("""SELECT a.attname, pg_catalog.format_type(a.atttypid,a.atttypmod)
                   FROM pg_catalog.pg_attribute a
                   WHERE a.attrelid=to_regclass(%s) AND a.attnum>0 AND NOT a.attisdropped
                   ORDER BY a.attnum""", ["public." + table])
    fields = cur.fetchall()
    if not fields:
        return None
    if not all(TYPES.fullmatch(kind) for _, kind in fields):
        raise BackupError("Schema contains an unsupported column type.")
    return fields


class LimitedBuffer(io.BytesIO):
    def write(self, data):
        if self.tell() + len(data) > MAX_RAW:
            raise BackupError("Snapshot exceeds the raw size limit.")
        return super().write(data)


def copy_out(cur, table, names):
    sql = f"COPY (SELECT {names} FROM {table} ORDER BY id) TO STDOUT WITH (FORMAT text, ENCODING 'UTF8')"
    buf = LimitedBuffer()
    if hasattr(cur, "copy_expert"):
        cur.copy_expert(sql, buf)
    else:
        with cur.copy(sql) as stream:
            for block in stream:
                buf.write(block)
    return buf.getvalue()


def copy_in(cur, table, names, data):
    sql = f"COPY {table} ({names}) FROM STDIN WITH (FORMAT text, ENCODING 'UTF8')"
    if hasattr(cur, "copy_expert"):
        cur.copy_expert(sql, io.BytesIO(data))
    else:
        with cur.copy(sql) as stream:
            stream.write(data)


def capture(cur, slot, layout):
    buf = io.BytesIO()
    total = 0
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED, compresslevel=4) as z:
        for table, fields in layout.items():
            names = ", ".join(ident(name) for name, _ in fields)
            data = copy_out(cur, "public." + ident(table), names)
            total += len(data)
            if total > MAX_RAW:
                raise BackupError("Snapshot exceeds the raw size limit.")
            z.writestr(table, data)
        z.writestr("manifest.json", json.dumps({"format": 1, "slot": slot, "layout": layout}))
    if buf.tell() > MAX_ARCHIVE:
        raise BackupError("Compressed snapshot exceeds the storage limit.")
    return cipher().encrypt(buf.getvalue())


def load(cur, slot):
    cur.execute(f"SELECT payload FROM {VAULT}.snapshots WHERE slot=%s", [slot])
    row = cur.fetchone()
    if not row:
        raise BackupError("No backup for the requested slot.")
    return bytes(row[0])


def unpack(payload, expected=None):
    archive = zipfile.ZipFile(io.BytesIO(cipher().decrypt(payload)))
    manifest = json.loads(archive.read("manifest.json"))
    if (manifest.get("format") != 1 or type(manifest["slot"]) is not int
            or (expected is not None and manifest["slot"] != expected)
            or not set(IMPORTANT).issubset(manifest["layout"])
            or sum(item.file_size for item in archive.infolist()) > MAX_RAW + MIB):
        raise BackupError("Snapshot is incompatible or incomplete.")
    return archive, manifest


def restore(cur, payload, slot=None, *, temporary=False):
    """Build independent recovery tables. Never truncate, replace or write live rows."""
    archive, manifest = unpack(payload, slot)
    schema = "trendpulse_recovery_" + str(manifest["slot"])
    if not temporary:
        cur.execute(f"CREATE SCHEMA {ident(schema)}")
        cur.execute(f"REVOKE ALL ON SCHEMA {ident(schema)} FROM PUBLIC")
    for table, fields in manifest["layout"].items():
        if not all(TYPES.fullmatch(kind) for _, kind in fields):
            raise BackupError("Unsupported recovery column type.")
        definitions = ", ".join(f"{ident(name)} {kind}" for name, kind in fields)
        names = ", ".join(ident(name) for name, _ in fields)
        if temporary:
            target = ident("check_" + table)
            cur.execute(f"CREATE TEMP TABLE {target} ({definitions}, PRIMARY KEY (id)) ON COMMIT DROP")
            target = "pg_temp." + target
        else:
            target = ident(schema) + "." + ident(table)
            cur.execute(f"CREATE TABLE {target} ({definitions}, PRIMARY KEY (id))")
        original = archive.read(table)
        copy_in(cur, target, names, original)
        if copy_out(cur, target, names) != original:
            raise BackupError("Restored data did not match the original snapshot.")
        if temporary:
            cur.execute(f"DROP TABLE {target}")
    return schema


def retain(records, current):
    """Keep the latest eight checkpoints, then one per UTC day for seven days."""
    keep, days, size = set(), set(), 0
    for slot, length in records:  # newest first
        day = slot // 4
        if len(keep) >= 2 and (current-slot >= 28 or size+length > MAX_STORED):
            break
        if len(keep) < 8 or day not in days:
            keep.add(slot)
            days.add(day)
            size += length
    return keep


def substantial_loss(cur, payload, slot):
    archive, _ = unpack(payload, slot)
    for table in IMPORTANT:
        prior = archive.read(table).count(b"\n")
        cur.execute(f"SELECT COUNT(*) FROM public.{ident(table)}")
        count = cur.fetchone()[0]
        if (prior and not count) or (prior >= 10 and count * 2 < prior):
            return True
    return False


@transaction.atomic
def checkpoint(*, accept_loss_for=None):
    now = timezone.now()
    slot = int(now.timestamp()) // INTERVAL
    with connection.cursor() as cur:
        begin(cur)
        cur.execute(f"SELECT slot FROM {VAULT}.snapshots ORDER BY slot DESC LIMIT 1")
        newest = cur.fetchone()
        previous = newest[0] if newest else None
        layout = {table: columns(cur, table) for table in app_tables()}
        missing = any(fields is None for fields in layout.values())
        if previous is not None:
            saved = load(cur, previous)
            if missing or (substantial_loss(cur, saved, previous) and previous != accept_loss_for):
                # Freeze retention and create only one isolated recovery per incident.
                schema = "trendpulse_recovery_" + str(previous)
                cur.execute("SELECT to_regnamespace(%s)", [schema])
                if cur.fetchone()[0] is None:
                    restore(cur, saved, previous)
                return "review"
            if previous == slot:
                restore(cur, saved, previous, temporary=True)
                return "verified"
        if missing:
            raise BackupError("Required application tables are missing.")
        payload = capture(cur, slot, layout)
        cur.execute(f"INSERT INTO {VAULT}.snapshots (slot,created,payload) VALUES (%s,%s,%s)",
                    [slot, now, payload])
        # Verify the stored bytes with a real restore before retiring any older backup.
        restore(cur, load(cur, slot), slot, temporary=True)
        cur.execute(f"SELECT slot, octet_length(payload) FROM {VAULT}.snapshots ORDER BY slot DESC")
        keep = retain(cur.fetchall(), slot)
        cur.execute(f"DELETE FROM {VAULT}.snapshots WHERE NOT (slot = ANY(%s))", [list(keep)])
    return "created"


def encrypted_export(recipient):
    """Re-encrypt the verified snapshot independently of Railway's Django secret."""
    with connection.cursor() as cur:
        cur.execute(f"SELECT payload FROM {VAULT}.snapshots ORDER BY slot DESC LIMIT 1")
        data = cipher().decrypt(bytes(cur.fetchone()[0]))
        return pyrage.encrypt(data, [recipient])
