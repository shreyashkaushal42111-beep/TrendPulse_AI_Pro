from datetime import timedelta

from django.contrib import admin
from django.utils import timezone
from api.collection_schedule import MAX_ATTEMPTS, current_slot
from api.models import CollectionRun


@admin.register(CollectionRun)
class CollectionRunAdmin(admin.ModelAdmin):
    list_display = ("key", "next_step", "fetched", "scheduled_attempts", "retry_after", "updated_at", "last_error")
    list_filter = ("next_step", "include_digests")
    search_fields = ("key",)

    def changelist_view(self, request, extra_context=None):
        if not self.has_view_permission(request):
            return super().changelist_view(request, extra_context)
        now = timezone.now()
        start, key = current_slot(now)
        run = CollectionRun.objects.filter(key=key).first()
        message = ""
        if run is None and now >= start + timedelta(minutes=10):
            message = "The current collection has not started. Check that the scheduled worker is running."
        elif run and run.next_step != "complete":
            if run.scheduled_attempts >= MAX_ATTEMPTS and (run.last_error or now > run.updated_at + timedelta(hours=1)):
                message = "The final automatic attempt has failed or is taking longer than expected. Check the worker before resuming this slot manually."
            elif run.last_error:
                message = "The current collection encountered an error. Its stage and next retry time are listed below."
            elif run.retry_after and now > run.retry_after + timedelta(minutes=10):
                message = "The current collection is overdue. Check the worker and its last recorded stage."
        return super().changelist_view(request, {**(extra_context or {}), "collection_notice": message})

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
