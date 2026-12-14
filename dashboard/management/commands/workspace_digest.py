from django.core.management.base import BaseCommand
from django.utils import timezone
from accounts.models import Workspace, ResearchBrief
from api.collection_signals import collection_report
from dashboard.personalization import RESEARCH_ACTIONS
from ml.research import agent

class Command(BaseCommand):
    help = "Create at most one private brief per user, watched topic and digest date."

    def add_arguments(self, parser):
        parser.add_argument("--changes-only", action="store_true",
                            help="Create briefs only for watched keywords with a measured collection-share change.")
        parser.add_argument("--snapshot", type=int, help="Use a specific collection for a changes-only digest.")

    def handle(self,*args,**kwargs):
        from django.core.management.base import CommandError
        from datetime import datetime

        snapshot = kwargs.get("snapshot")
        changes_only = kwargs.get("changes_only", False)
        if snapshot and not changes_only:
            raise CommandError("--snapshot requires --changes-only")
        changed = set()
        digest_date = timezone.localdate()
        if changes_only:
            report = collection_report(snapshot)
            if report is None:
                raise CommandError("Unknown collection snapshot.")
            changed = {row["term"] for row in report["signals"]}
            if not changed:
                self.stdout.write("No qualifying changes for this collection.")
                return
            snapshot = report["current"]["id"]
            digest_date = timezone.localdate(datetime.fromisoformat(report["current"]["time"]))
        created = 0
        for workspace in Workspace.objects.prefetch_related("watchlist").iterator(chunk_size=50):
            for trend in workspace.watchlist.all():
                if changes_only and trend.keyword.casefold() not in changed:
                    continue
                if changes_only:
                    question = f'What changed for keyword "{trend.keyword}" in this collection?'
                else:
                    question = RESEARCH_ACTIONS.get(workspace.role,RESEARCH_ACTIONS["Creator"])[1].format(topic=trend.keyword)
                state = {"role": workspace.role, "question": question}
                if snapshot:
                    state["snapshot_id"] = snapshot
                _, inserted = ResearchBrief.objects.get_or_create(
                    user_id=workspace.user_id, digest_topic=trend, digest_date=digest_date,
                    defaults={"question":question, "result":lambda:agent().invoke(state)},
                )
                created += int(inserted)
        self.stdout.write(f"Created {created} private watchlist briefs.")

