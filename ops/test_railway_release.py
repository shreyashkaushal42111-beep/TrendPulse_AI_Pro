"""Exercise recovery with disposable Git remotes and simulated Railway results."""

from contextlib import chdir
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from ops import railway_release as release
from ops.railway_release import BACKUP, LIVE, git, remote, run, tree


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(chdir(temp))
        # Keep the disposable repositories independent of checkout credentials and user settings.
        self.enterContext(patch.dict(os.environ, {
            "STATUS_SHA": "", "GITHUB_SHA": "", "GIT_CONFIG_COUNT": "0",
            "GIT_CONFIG_GLOBAL": str(Path(temp) / "test.gitconfig"),
        }))
        git("init", "--quiet", "--bare", "server.git")
        git("init", "--quiet", "--initial-branch=main", "client")
        self.enterContext(chdir("client"))
        git("config", "user.name", "Release test")
        git("config", "user.email", "release@example.invalid")
        git("config", "commit.gpgsign", "false")
        git("remote", "add", "origin", str(Path("../server.git").resolve()))
        self.status = self.enterContext(patch.object(release, "railway_status", return_value="success"))
        self.health = self.enterContext(patch.object(release, "healthy", return_value=True))
        self.good = self.push_main("stable")
        git("push", "-q", "origin", f"{self.good}:refs/heads/{LIVE}")
        self.new = self.push_main("candidate")

    def push_main(self, text):
        Path("app.txt").write_text(text)
        git("add", "app.txt")
        git("commit", "-qm", text)
        git("push", "-q", "origin", "main")
        os.environ["GITHUB_SHA"] = git("rev-parse", "HEAD")
        return os.environ["GITHUB_SHA"]

    def test_failed_build_restores_tree_once_then_allows_new_release(self):
        run("publish")
        self.assertEqual(remote(BACKUP), self.good)
        self.assertEqual(remote(LIVE), self.new)
        self.status.return_value = "failure"
        run("monitor")
        restored = remote(LIVE)
        self.assertEqual(tree(restored), tree(self.good))
        self.assertEqual(git("rev-parse", restored + "^"), self.new)
        self.assertEqual(remote("main"), self.new)
        with self.assertRaisesRegex(RuntimeError, "already restored"):
            run("monitor")
        run("publish")
        self.assertEqual(remote(LIVE), restored)
        self.status.return_value = "success"
        fixed = self.push_main("fix")
        run("publish")
        self.assertEqual(remote(BACKUP), restored)
        self.assertEqual(tree(remote(LIVE)), tree(fixed))
        run("monitor")
        self.assertEqual(remote("main"), fixed)

    def test_later_outage_uses_latest_verified_checkpoint(self):
        run("publish")
        last = self.push_main("later")
        run("publish")
        self.assertEqual(remote(BACKUP), self.new)
        self.health.return_value = False
        run("monitor")
        self.assertEqual(tree(remote(LIVE)), tree(self.new))
        self.assertEqual(remote("main"), last)

    def test_do_not_promote_an_unhealthy_release(self):
        run("publish")
        self.health.return_value = False
        self.push_main("fix")
        run("publish")
        self.assertEqual(remote(BACKUP), self.good)

    def test_ignore_obsolete_status_pending_or_concurrently_recovered_release(self):
        run("publish")
        os.environ["STATUS_SHA"] = self.good
        self.status.return_value = "error"
        run("monitor")
        os.environ["STATUS_SHA"] = ""
        self.status.return_value = "pending"
        run("monitor")
        self.status.side_effect = ["failure", "success"]
        run("monitor")
        self.assertEqual(remote(LIVE), self.new)

    def test_do_not_overwrite_concurrent_release(self):
        run("publish")
        newer = self.push_main("newer")

        def racing_probe(_sha):
            git("push", "-q", "origin", f"{newer}:refs/heads/{LIVE}")
            return False

        self.health.side_effect = racing_probe
        run("monitor")
        self.assertEqual(remote(LIVE), newer)

    def test_no_initial_release_without_a_healthy_checkpoint(self):
        self.health.return_value = False
        with self.assertRaisesRegex(RuntimeError, "verified recovery point"):
            run("publish")
        self.assertEqual(remote(LIVE), self.good)
        self.assertIsNone(remote(BACKUP))

    def test_unmanaged_deployment_is_never_replaced(self):
        git("switch", "-q", "-c", "manual", self.good)
        git("commit", "-qm", "manual edit", "--allow-empty")
        git("push", "-q", "origin", f"HEAD:refs/heads/{LIVE}")
        with self.assertRaisesRegex(RuntimeError, "independent changes"):
            run("publish")


class ProbeTests(unittest.TestCase):
    @patch.object(release.time, "sleep")
    @patch.object(release, "check_page")
    def test_transient_error_recovers_and_persistent_error_retries(self, check, sleep):
        def outage(path, _sha):
            if path == "/channels/" and not sleep.called:
                raise TimeoutError("cold start")

        check.side_effect = outage
        self.assertTrue(release.healthy("rev"))
        sleep.assert_called_once_with(30)
        sleep.reset_mock()
        check.side_effect = TimeoutError("persistent")
        self.assertFalse(release.healthy("rev"))
        self.assertEqual(sleep.call_count, 2)

    @patch.object(release, "fetch")
    def test_catch_wrong_revision_broken_overview_and_missing_assets(self, fetch):
        for path, response in [("/health/", (b"ok", "old")),
                               ("/api/overview/", (b"{}", None)),
                               ("/channels/compare/", (b"<html>TrendPulse</html>", None))]:
            with self.subTest(path=path), self.assertRaises(ValueError):
                fetch.return_value = response
                release.check_page(path, "new")

    @patch.dict(os.environ, {"GITHUB_REPOSITORY": "owner/repo"})
    @patch.object(release.subprocess, "check_output")
    def test_only_trusted_railway_status_is_used(self, query):
        def status(actor, state):
            return {"creator": {"login": actor}, "context": release.CONTEXT, "state": state}

        query.return_value = json.dumps([status("other", "failure"), status("railway-app[bot]", "success"),
                                         status("railway-app[bot]", "pending")])
        self.assertEqual(release.railway_status("test"), "success")
