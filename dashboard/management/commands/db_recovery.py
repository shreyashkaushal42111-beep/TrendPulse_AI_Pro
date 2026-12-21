from pathlib import Path

import pyrage
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

from dashboard import db_backup as backup


class Command(BaseCommand):
    help = "Check or stage an encrypted backup without replacing live application tables."

    def add_arguments(self, parser):
        parser.add_argument("action", choices=["list", "backup", "verify", "stage"])
        parser.add_argument("--slot", type=int)
        parser.add_argument("--archive", type=Path)
        parser.add_argument("--identity", type=Path)
        parser.add_argument("--accept-loss-for", type=int,
                            help="Resume snapshots after confirming a legitimate deletion for this slot.")

    def handle(self, *args, **opt):
        try:
            if opt["action"] == "backup":
                return backup.checkpoint(accept_loss_for=opt["accept_loss_for"])
            if connection.vendor != "postgresql":
                raise CommandError("Use PostgreSQL for backup recovery.")
            with transaction.atomic(), connection.cursor() as cur:
                backup.begin(cur)
                if opt["action"] == "list":
                    cur.execute(f"SELECT slot, created, octet_length(payload) FROM {backup.VAULT}.snapshots "
                                "ORDER BY slot DESC")
                    for slot, created, size in cur:
                        self.stdout.write(f"{slot}  {created.isoformat()}  {size} bytes")
                    return
                if opt["archive"]:
                    if not opt["identity"] or opt["slot"] is not None:
                        raise CommandError("Use --archive and --identity together without --slot.")
                    key = pyrage.x25519.Identity.from_str(opt["identity"].read_text().strip())
                    plain = pyrage.decrypt(opt["archive"].read_bytes(), [key])
                    payload = backup.cipher().encrypt(plain)
                elif opt["slot"] is not None and not opt["identity"]:
                    payload = backup.load(cur, opt["slot"])
                else:
                    raise CommandError("Specify --slot or provide an encrypted archive and identity.")
                verify = opt["action"] == "verify"
                name = backup.restore(cur, payload, opt["slot"], temporary=verify)
                return "Verified using temporary tables." if verify else f"Staged data in {name}."
        except CommandError:
            raise
        except Exception as exc:
            raise CommandError(f"Recovery stopped ({type(exc).__name__}). No changes committed.") from None
