from datetime import timedelta
from types import SimpleNamespace
from unittest import skipUnless
from unittest.mock import patch

import jwt
import pyrage
from cryptography.fernet import InvalidToken
from cryptography.hazmat.primitives.asymmetric import rsa
from django.contrib.auth import get_user_model
from django.db import connection
from django.test import SimpleTestCase, TransactionTestCase
from django.utils import timezone

from accounts.models import ResearchBrief, ShortPlan, Workspace
from api.models import Trend
from dashboard import db_backup as db, scheduled_backup as api, scheduled_refresh as auth


class BackupPolicyTests(SimpleTestCase):
    def test_permissions_and_regular_workflow_cannot_export(self):
        for path in ["/ops/database-backup/", "/ops/encrypted-archive/"]:
            self.assertEqual(self.client.get(path).status_code, 405)
            self.assertEqual(self.client.post(path).status_code, 403)
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        now = int(timezone.now().timestamp())
        claims = dict(iss=auth.ISSUER, aud=api.AUDIENCE, iat=now, nbf=now-5, exp=now+120,
                      repository_id="1347036395", workflow_ref=api.WORKFLOW,
                      ref="refs/heads/main", event_name="schedule", repository_visibility="public")

        def post(path, **kwargs):
            token = jwt.encode({**claims, **kwargs}, key, algorithm="RS256", headers={"kid": "test"})
            return self.client.post("/ops/" + path + "/", HTTP_AUTHORIZATION="Bearer " + token)

        with patch.object(auth.KEYS, "get_signing_keys", return_value=[
                SimpleNamespace(key_id="test", key=key.public_key())]), \
                patch.object(api, "checkpoint", return_value="created") as check, \
                patch.object(api, "encrypted_export", return_value=b"encrypted") as export:
            self.assertEqual(post("database-backup").json(), {"status": "created"})
            self.assertEqual(post("encrypted-archive").status_code, 403)
            self.assertEqual(post("database-backup", workflow_ref=auth.WORKFLOW).status_code, 403)
            self.assertEqual(post("database-backup", event_name="push").status_code, 403)
            claims.update(aud="trendpulse-private-archive", workflow_ref=api.EXPORT_WORKFLOW,
                          repository_id="1505679224", repository_visibility="private")
            for bad in [dict(repository_visibility="public"), dict(repository_id="1"),
                        dict(ref="refs/heads/other"), dict(event_name="pull_request"), dict(aud=api.AUDIENCE)]:
                self.assertEqual(post("encrypted-archive", **bad).status_code, 403)
            export.assert_not_called()
            self.assertEqual(post("encrypted-archive").content, b"encrypted")
            check.return_value = "review"
            self.assertEqual(post("encrypted-archive").status_code, 409)
            export.assert_called_once()

    def test_retention_and_authenticated_encryption(self):
        records = [(slot, 1024) for slot in range(100, 50, -1)]
        retained = db.retain(records, 100)
        self.assertTrue(set(range(93, 101)).issubset(retained))
        self.assertNotIn(72, retained)
        self.assertEqual(db.retain([(100, 10), (99, 30), (98, db.MAX_STORED)], 100), {100, 99})
        payload = db.cipher().encrypt(b"sample")
        with self.assertRaises(InvalidToken):
            db.cipher().decrypt(payload[:-8] + b"bad-data")
        self.assertNotIn("django_session", db.app_tables())
        self.assertNotIn("dashboard_youtubeconnection", db.app_tables())


@skipUnless(connection.vendor == "postgresql", "PostgreSQL recovery integration")
class DatabaseRecoveryTests(TransactionTestCase):
    def test_backup_restore_freeze_and_rehearsal(self):
        account = get_user_model().objects.create_user(username="recovery-fixture")
        plan = ShortPlan.objects.create(user=account, client_id="my-short", title="Review", notes="One\nTwo")
        workspace = Workspace.objects.create(user=account, role="Researcher", interests="news\ttravel")
        topic = Trend.objects.create(keyword="journey", frequency=2, growth_rate=1)
        workspace.watchlist.add(topic)
        answer = {"text": "Mumbai\nजयपुर", "matches": [1, 3]}
        brief = ResearchBrief.objects.create(user=account, question="What changed?", result=answer)
        stamp = timezone.now()
        slot = int(stamp.timestamp()) // db.INTERVAL
        self.assertEqual(db.checkpoint(), "created")
        self.assertEqual(db.checkpoint(), "verified")
        identity = pyrage.x25519.Identity.generate()
        encrypted = db.encrypted_export(identity.to_public())
        self.assertNotIn(b"recovery-fixture", encrypted)
        recovered = pyrage.decrypt(encrypted, [identity])
        self.assertIn(b"recovery-fixture", db.unpack(db.cipher().encrypt(recovered))[0].read("auth_user"))
        with patch.object(db.timezone, "now", return_value=stamp + timedelta(hours=6)), \
                patch.object(db, "restore", side_effect=db.BackupError("test failed restore")):
            with self.assertRaises(db.BackupError):
                db.checkpoint()
        brief.delete()
        with patch.object(db.timezone, "now", return_value=stamp + timedelta(hours=6)):
            self.assertEqual(db.checkpoint(), "review")
            self.assertEqual(db.checkpoint(), "review")
        self.assertFalse(ResearchBrief.objects.exists())
        with connection.cursor() as cur:
            cur.execute(f"SELECT count(*) FROM {db.VAULT}.snapshots")
            self.assertEqual(cur.fetchone()[0], 1)
            schema = f"trendpulse_recovery_{slot}"
            cur.execute(f"SELECT result->>'text' FROM {schema}.accounts_researchbrief")
            self.assertEqual(cur.fetchone()[0], answer["text"])
            cur.execute(f"SELECT count(*) FROM {schema}.accounts_workspace_watchlist")
            self.assertEqual(cur.fetchone()[0], 1)
            cur.execute(f"SELECT interests FROM {schema}.accounts_workspace")
            self.assertEqual(cur.fetchone()[0], "news\ttravel")
            cur.execute(f"SELECT user_id, notes, revision::text FROM {schema}.accounts_shortplan")
            self.assertEqual(cur.fetchone(), (account.pk, plan.notes, str(plan.revision)))
