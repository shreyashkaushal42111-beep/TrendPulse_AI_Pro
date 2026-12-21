"""A fixed-scope refresh authenticated with short-lived GitHub Actions tokens."""
from django.core.management import call_command
from django.core.management.base import CommandError
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
import jwt

from api.collection_schedule import current_slot
from api.models import CollectionRun

ISSUER = "https://token.actions.githubusercontent.com"
AUDIENCE = "trendpulse-youtube-refresh"
WORKFLOW = "shreyashkaushal42111-beep/TrendPulse_AI_Pro/.github/workflows/youtube-refresh.yml@refs/heads/main"
KEYS = jwt.PyJWKClient(ISSUER + "/.well-known/jwks", timeout=5)


def authorized(token, *, workflow=WORKFLOW, audience=AUDIENCE, events=("schedule", "workflow_dispatch", "push"),
               repository_id="1347036395", visibility=None):
    if len(token) > 8192 or token.count(".") != 2:
        return False
    try:
        # Reject unrelated tokens before contacting GitHub. Only the verified
        # claims below authorize a refresh. Never use a token-supplied key URL.
        if jwt.decode(token, options={"verify_signature": False}).get("workflow_ref") != workflow:
            return False
        # Unknown key IDs must not force an outbound JWKS refresh on every request.
        header = jwt.get_unverified_header(token)
        if header.get("alg") != "RS256" or not header.get("kid"):
            return False
        key = next((k for k in KEYS.get_signing_keys() if k.key_id == header["kid"]), None)
        if key is None:
            return False
        claims = jwt.decode(token, key.key, algorithms=["RS256"], issuer=ISSUER, audience=audience,
                            options={"require": ["iat", "exp", "nbf"]}, leeway=10)
    except (jwt.PyJWTError, ValueError, TypeError, OverflowError):
        return False
    return (claims.get("repository_id") == repository_id
            and (visibility is None or claims.get("repository_visibility") == visibility)
            and claims.get("workflow_ref") == workflow
            and claims.get("ref") == "refs/heads/main"
            and claims.get("event_name") in events)


@csrf_exempt  # No cookie or session authority. Only a signed workflow token is accepted.
@require_POST
def refresh_slot(request):
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    if scheme != "Bearer" or not authorized(token):
        return JsonResponse({"error": "Unauthorized"}, status=403)
    _, key = current_slot(timezone.now())
    try:
        call_command("collection_cycle", key=key, capture_only=True, require_data=True)
    except CommandError:
        return JsonResponse({"slot": key, "error": "Collection incomplete"}, status=503)
    run = CollectionRun.objects.select_related("snapshot").get(key=key)
    if not run.snapshot_id or not run.fetched:
        return JsonResponse({"slot": key, "error": "No observations"}, status=503)
    return JsonResponse({"slot": key, "videos": run.fetched, "captured_at": run.snapshot.captured_at})
