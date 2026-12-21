from datetime import timedelta

from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q
from django.utils import timezone

from api.collection_schedule import KEY_PREFIX, MAX_ATTEMPTS, RETRY_MINUTES, current_slot
from api.models import CollectionRun


class Command(BaseCommand):
    help = "Process the current six-hour collection slot and resume previously captured work when due."

    def handle(self, *args, **options):
        now = timezone.now()
        _, key = current_slot(now)
        current, _ = CollectionRun.objects.get_or_create(key=key, defaults={"include_digests": True})
        # A missed slot cannot be reconstructed. Old runs with real observations
        # may still have an index or digest stage to finish.
        older = CollectionRun.objects.filter(
            key__startswith=KEY_PREFIX, snapshot__isnull=False, next_step__in=["index", "digest"],
            scheduled_attempts__lt=MAX_ATTEMPTS,
        ).exclude(pk=current.pk).filter(Q(retry_after__lte=now) | Q(retry_after=None)).order_by("key").first()
        failed = []
        for run in (current, older):
            if run is None or run.next_step == "complete" or run.scheduled_attempts >= MAX_ATTEMPTS:
                continue
            now = timezone.now()
            attempt = run.scheduled_attempts + 1
            retry = now + timedelta(minutes=RETRY_MINUTES[attempt - 1]) if attempt < MAX_ATTEMPTS else None
            claimed = CollectionRun.objects.filter(pk=run.pk, scheduled_attempts=run.scheduled_attempts).exclude(
                next_step="complete"
            ).filter(Q(retry_after__lte=now) | Q(retry_after=None)).update(
                scheduled_attempts=attempt, retry_after=retry, updated_at=now, last_error="",
            )
            if not claimed:
                continue
            try:
                call_command("collection_cycle", key=run.key, digests=run.include_digests, require_data=True,
                             stdout=self.stdout, stderr=self.stderr)
            except CommandError as error:
                self.stderr.write(str(error))
                failed.append(run.key)
            else:
                CollectionRun.objects.filter(pk=run.pk, next_step="complete").update(retry_after=None)
        if failed:
            raise CommandError("Collection needs attention for " + ", ".join(failed))
