"""Private, versioned Shorts plans. Anonymous planning stays in browser storage."""
import json
import re
import uuid
from datetime import date
from urllib.parse import parse_qs, urlsplit

from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_http_methods

from accounts.models import ShortPlan

FIELDS = ("title", "channel", "stage", "url", "notes")
STAGES = {key for key, _ in ShortPlan.STAGES}


def video_link(value):
    if not value:
        return True
    if "\\" in value or any(c.isspace() for c in value):
        return False
    url = urlsplit(value)
    if url.scheme != "https" or url.username is not None or url.port not in (None, 443):
        return False
    if url.hostname == "youtu.be":
        return bool(re.fullmatch(r"/[\w-]{11}/?", url.path, re.ASCII))
    if url.hostname not in ("youtube.com", "www.youtube.com", "m.youtube.com"):
        return False
    if url.path == "/watch":
        key = parse_qs(url.query, keep_blank_values=True).get("v", [""])[0]
        return bool(re.fullmatch(r"[\w-]{11}", key, re.ASCII))
    return bool(re.fullmatch(r"/shorts/[\w-]{11}/?", url.path, re.ASCII))


def plan_id(item):
    value = item.get("id") if isinstance(item, dict) else None
    if not isinstance(value, str) or not re.fullmatch(r"[\w-]{1,64}", value, re.ASCII):
        raise ValueError
    return value


def values(item):
    fields = {}
    for key in FIELDS:
        value = item.get(key)
        limit = ShortPlan._meta.get_field(key).max_length
        if not isinstance(value, str) or "\x00" in value or len(value.encode("utf-16-le")) > 2 * limit:
            raise ValueError
        fields[key] = value
    if not fields["title"].strip() or fields["stage"] not in STAGES or not video_link(fields["url"]):
        raise ValueError
    target = item.get("date")
    if not isinstance(target, str) or (target and not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", target)):
        raise ValueError
    fields["target_date"] = date.fromisoformat(target) if target else None
    return fields


def user_plans(user):
    return [
        {**{key: getattr(row, key) for key in FIELDS}, "id": row.client_id, "revision": str(row.revision),
         "date": row.target_date.isoformat() if row.target_date else ""}
        for row in ShortPlan.objects.filter(user=user)
    ]


@never_cache
@require_GET
def planner(request):
    return render(request, "studio/shorts.html", {
        "section": "shorts",
        "account_plans": user_plans(request.user) if request.user.is_authenticated else None,
    })


@transaction.atomic
def apply_change(user, data):
    # Scope every read and write to the session, even for imported browser IDs.
    owned = ShortPlan.objects.filter(user=user)
    action = data.get("action")
    if action == "import":
        items = data.get("plans")
        if not isinstance(items, list) or not 1 <= len(items) <= 100:
            raise ValueError
        incoming = [(plan_id(item), values(item)) for item in items]
        if len({key for key, _ in incoming}) != len(incoming):
            raise ValueError
        for key, fields in reversed(incoming):
            # Never replace an account edit with an old browser copy.
            owned.get_or_create(user=user, client_id=key, defaults=fields)
        return True
    item = data.get("plan")
    key = plan_id(item)
    if action == "create":
        fields = values(item)
        row, created = owned.get_or_create(user=user, client_id=key, defaults=fields)
        return created or all(getattr(row, k) == v for k, v in fields.items())
    if action not in ("update", "remove") or not isinstance(item.get("revision"), str):
        raise ValueError
    # A stale device cannot overwrite an edit or remove a newer version.
    target = owned.filter(client_id=key, revision=uuid.UUID(item["revision"]))
    if action == "remove":
        return bool(target.delete()[0])
    return bool(target.update(revision=uuid.uuid4(), **values(item)))


@never_cache
@require_http_methods(["GET", "POST"])
def plans_api(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in again to access your plans."}, status=401)
    # A tab left open while switching accounts must not save to the new account.
    if request.headers.get("X-Planner-Account") != str(request.user.pk):
        return JsonResponse({"error": "Your account changed. Reload this page."}, status=403)
    if request.method == "POST":
        if request.content_type != "application/json":
            return JsonResponse({"error": "Expected JSON."}, status=415)
        try:
            data = json.loads(request.body)
            if not isinstance(data, dict):
                raise ValueError
            success = apply_change(request.user, data)
        except (ValueError, RecursionError):
            return JsonResponse({"error": "Check the title, stage, date and YouTube link."}, status=400)
        if not success:
            return JsonResponse({"error": "This Short changed on another device.",
                                 "plans": user_plans(request.user)}, status=409)
    return JsonResponse({"plans": user_plans(request.user)})
