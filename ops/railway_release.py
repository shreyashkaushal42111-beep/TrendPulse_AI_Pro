"""Publish tested main revisions and recover Railway without rewriting Git history."""

from concurrent.futures import ThreadPoolExecutor
import gzip
from http.client import HTTPException
import json
import os
import re
import subprocess
import sys
import time
from urllib.request import Request, urlopen


SITE = "https://trendpulseaipro-production.up.railway.app"
CONTEXT = "positive-benevolence - TrendPulse_AI_Pro"
LIVE = "render-deploy"
BACKUP = "railway-stable"
BOT = "github-actions[bot]"
PAGES = ("/health/", "/", "/discover/", "/channels/", "/channels/compare/", "/api/overview/")


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def remote(branch):
    row = git("ls-remote", "--heads", "origin", "refs/heads/" + branch)
    return row.split()[0] if row else None


def ancestor(old, new):
    return git("merge-base", old, new) == old


def tree(sha):
    return git("rev-parse", sha + "^{tree}")


def snapshot(action, source, live):
    """Commit an exact Git tree. The previous deployment always remains a parent."""
    parents = ["-p", live]
    if action == "release":
        parents.extend(["-p", source])
    return git("-c", "user.name=" + BOT, "-c", "user.email=41898282+" + BOT + "@users.noreply.github.com",
               "commit-tree", tree(source), *parents, "-m", f"TrendPulse {action} {source}")


def managed(live, main):
    if ancestor(live, main):
        return True
    # After a rollback, only our exact recovery or release snapshots may diverge.
    match = re.fullmatch(r"TrendPulse (restore|release) ([0-9a-f]{40})", git("show", "-s", "--format=%s", live))
    if not match or git("show", "-s", "--format=%an", live) != BOT:
        return False
    action, source = match.groups()
    if tree(live) != tree(source):
        return False
    if action == "restore":
        return ancestor(source, git("rev-parse", live + "^1"))
    return git("rev-parse", live + "^2") == source and ancestor(source, main)


def railway_status(sha):
    repo = os.environ["GITHUB_REPOSITORY"]
    statuses = json.loads(subprocess.check_output(
        ["gh", "api", f"repos/{repo}/commits/{sha}/statuses?per_page=100"]
    ))
    # The webhook is only a wake-up signal. Read the newest trusted status independently.
    for item in statuses:
        if item["context"] == CONTEXT and (item.get("creator") or {}).get("login") == "railway-app[bot]":
            return item["state"]
    return None


def fetch(path):
    url = SITE + path
    headers = {"User-Agent": "TrendPulse-Health/1.0", "Accept-Encoding": "gzip",
               "Cache-Control": "no-cache"}
    if SITE.startswith("http://127.0.0.1:"):
        headers["X-Forwarded-Proto"] = "https"
    request = Request(url, headers=headers)
    with urlopen(request, timeout=20) as response:
        if response.status != 200 or response.geturl() != url:
            raise ValueError(f"{path} returned an unexpected status or redirect")
        body = response.read()
        if response.headers.get("Content-Encoding") == "gzip":
            body = gzip.decompress(body)
        return body, response.headers.get("X-TrendPulse-Revision")


def check_page(path, sha):
    body, revision = fetch(path)
    if path == "/health/":
        # The initial pre-monitor release has no revision header.
        if body.strip() != b"ok" or (revision and revision != sha):
            raise ValueError("Health or active revision mismatch")
    elif path == "/api/overview/":
        data = json.loads(body)
        if not isinstance(data, dict) or not {"videos", "trends"}.issubset(data):
            raise ValueError("Invalid overview data")
    elif b"trendpulse" not in body.lower() or b"</html>" not in body.lower():
        raise ValueError(f"Invalid HTML at {path}")
    if path == "/channels/compare/":
        for name in ("assistant", "channel-compare"):
            match = re.search(rb'src="(/static/studio/' + name.encode() + rb'(?:\.[a-f0-9]+)?\.js)"', body)
            if not match or not fetch(match[1].decode())[0].strip():
                raise ValueError(f"Missing {name} script")


def healthy(sha, attempts=3):
    for attempt in range(attempts):
        try:
            with ThreadPoolExecutor(max_workers=3) as pool:
                list(pool.map(lambda path: check_page(path, sha), PAGES))
            print(f"Live checks passed for {sha}.")
            return True
        except (HTTPException, OSError, ValueError, EOFError) as error:
            print(f"Probe {attempt + 1}/{attempts} failed: {error}", flush=True)
            if attempt + 1 < attempts:
                time.sleep(30)
    return False


def publish(main, live, backup):
    if main != os.environ["GITHUB_SHA"] or ancestor(main, live):
        print("Skipping a superseded, previously published or rolled-back commit.")
        return
    if railway_status(live) == "success" and healthy(live, attempts=2):
        backup = live
    if not backup:
        raise RuntimeError("Cannot release without a verified recovery point.")
    target = main if ancestor(live, main) else snapshot("release", main, live)
    if main != remote("main") or live != remote(LIVE):
        print("The source changed during validation. Skipping the outdated release.")
        return
    # All-or-nothing and fast-forward only. A rejected push never loses a checkpoint.
    git("push", "--atomic", "origin", f"{backup}:refs/heads/{BACKUP}", f"{target}:refs/heads/{LIVE}")
    print(f"Published {target} from {main}. Recovery point: {backup}.")


def monitor(live, backup):
    event = os.environ.get("STATUS_SHA")
    if event and event != live:
        print("Ignoring a status for an older deployment.")
        return
    state = railway_status(live)
    if state == "pending":
        print("Railway is still deploying. The next check will verify the result.")
        return
    if state not in ("failure", "error") and healthy(live):
        return
    if not backup or backup == live or git("show", "-s", "--format=%s", live) == f"TrendPulse restore {backup}":
        raise RuntimeError("Recovery point unavailable or already restored. Inspect Railway and database health.")
    if live != remote(LIVE) or backup != remote(BACKUP) or state != railway_status(live):
        print("Deployment changed during checks. No rollback needed from this run.")
        return
    target = snapshot("restore", backup, live)
    git("push", "origin", f"{target}:refs/heads/{LIVE}")
    print(f"::warning::Requested recovery of {backup} as {target} after failure of {live}.")
    print("The next Railway status event will check the restored app.")


def run(command):
    main, live, backup = remote("main"), remote(LIVE), remote(BACKUP)
    if not main or not live or not managed(live, main):
        raise RuntimeError("Unexpected deployment history. Refusing to replace independent changes.")
    if backup and not ancestor(backup, live):
        raise RuntimeError("Recovery point is outside the deployment history.")
    if command == "publish":
        publish(main, live, backup)
    elif command == "monitor":
        monitor(live, backup)
    else:
        raise ValueError("Expected publish or monitor")


if __name__ == "__main__":
    if sys.argv[1] == "smoke":
        SITE = "http://127.0.0.1:8000"
        if not healthy(os.environ["GITHUB_SHA"], attempts=1):
            sys.exit("Local production checks failed.")
    else:
        run(sys.argv[1])
