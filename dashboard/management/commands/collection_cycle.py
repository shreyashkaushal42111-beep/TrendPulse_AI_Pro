from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from api.collection_schedule import current_slot
from api.models import CollectionRun, CollectionSnapshot
from dashboard.views import collect_live_youtube_data
from ml.vectors import build_index


class Command(BaseCommand):
    help = "Collect YouTube data, update the semantic index and optionally prepare private watchlist digests."

    def add_arguments(self, parser):
        parser.add_argument("--key", required=True, help="Use one stable key per intended collection slot.")
        parser.add_argument("--capture-only", action="store_true", help="Capture the current hosted slot without model or digest work.")
        parser.add_argument("--digests", action="store_true", help="Include measured watchlist changes.")
        parser.add_argument("--require-data", action="store_true", help="Retry collection if the upstream list is empty.")

    def handle(self, *args, **options):
        key = options["key"].strip()
        if not key or len(key) > 100:
            raise CommandError("A collection key must contain 1 to 100 characters.")
        capture_only = options["capture_only"]
        if capture_only and (options["digests"] or key != current_slot(timezone.now())[1]):
            raise CommandError("Capture only supports the current slot without digests.")
        run, _ = CollectionRun.objects.get_or_create(key=key, defaults={"include_digests": options["digests"]})
        if run.include_digests != options["digests"]:
            raise CommandError("Retry this key with its original digest option.")

        while True:
            step = None
            try:
                with transaction.atomic():
                    run = CollectionRun.objects.select_for_update().get(pk=run.pk)
                    step = run.next_step
                    if step == "complete":
                        break
                    if step == "collect":
                        at = timezone.now()
                        if capture_only:
                            start, current_key = current_slot(at)
                            if key != current_key:
                                raise CommandError("Slot expired.")
                            # A manual refresh in this slot already created real evidence.
                            run.snapshot = CollectionSnapshot.objects.filter(
                                captured_at__gte=start, captured_at__lte=at).first()
                            if run.snapshot:
                                run.fetched = len(run.snapshot.videos)
                                run.next_step = "complete"
                                run.last_error = ""
                                run.save()
                                break
                        run.fetched, _, _ = collect_live_youtube_data(collection_time=at)
                        if not run.fetched and (capture_only or options["require_data"]):
                            raise EmptyCollection
                        if run.fetched:
                            run.snapshot = CollectionSnapshot.objects.get(captured_at=at)
                        run.next_step = "complete" if capture_only else "index"
                    elif step == "index":
                        build_index()
                        run.next_step = "digest" if run.include_digests and run.snapshot_id else "complete"
                    elif step == "digest":
                        call_command("workspace_digest", changes_only=True, snapshot=run.snapshot_id, stdout=self.stdout)
                        run.next_step = "complete"
                    else:
                        raise CommandError("Unknown collection cycle step.")
                    run.last_error = ""
                    run.save()
            except Exception as exc:
                # Upstream exceptions can contain a credential-bearing request URL.
                # Store only the failure type, and only if another worker has not advanced the slot.
                if step:
                    CollectionRun.objects.filter(pk=run.pk, next_step=step).update(
                        last_error=type(exc).__name__, updated_at=timezone.now()
                    )
                raise CommandError(f"Cycle paused during {step or 'startup'} ({type(exc).__name__}). Retry the same key.") from None
            self.stdout.write(f"Finished {step}.")
        self.stdout.write(f"{run.key}: complete; {run.fetched} videos fetched.")


class EmptyCollection(Exception):
    """The source returned no observations for a scheduled run."""
