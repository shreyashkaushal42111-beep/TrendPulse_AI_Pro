"""Scheduled requests may receive a receipt or an archive encrypted to a fixed recipient."""
import logging

import pyrage
from django.http import HttpResponse, JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from dashboard.db_backup import checkpoint, encrypted_export
from dashboard.scheduled_refresh import authorized

AUDIENCE = "trendpulse-postgres-backup"
WORKFLOW = "shreyashkaushal42111-beep/TrendPulse_AI_Pro/.github/workflows/database-backup.yml@refs/heads/main"
EXPORT_WORKFLOW = "shreyashkaushal42111-beep/TrendPulse-Backups/.github/workflows/archive.yml@refs/heads/main"
RECIPIENT = "age19p36sv5j9vwwa4yj700ygd59288aq66netvyf7lf7z6l5cezrfgsk483uc"


@csrf_exempt
@require_POST
def backup_database(request):
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    if scheme != "Bearer":
        return JsonResponse({"error": "Unauthorized"}, status=403)
    export = request.path == "/ops/encrypted-archive/"
    options = {"workflow": WORKFLOW, "audience": AUDIENCE, "events": {"schedule", "workflow_dispatch"}}
    if export:
        options.update(workflow=EXPORT_WORKFLOW, audience="trendpulse-private-archive",
                       repository_id="1505679224", visibility="private")
    if not authorized(token, **options):
        return JsonResponse({"error": "Unauthorized"}, status=403)
    try:
        result = checkpoint()
        if result == "review":
            return JsonResponse({"status": result}, status=409)
        if export:
            # No request parameter can supply a new destination or encryption key.
            data = encrypted_export(pyrage.x25519.Recipient.from_str(RECIPIENT))
            return HttpResponse(data, content_type="application/octet-stream",
                                headers={"Cache-Control": "private, no-store"})
        return JsonResponse({"status": result})
    except Exception as exc:
        # COPY errors can contain personal information. Never log the raw message.
        logging.getLogger(__name__).error("Database backup failed (%s)", type(exc).__name__)
        return JsonResponse({"status": "failed"}, status=503)
