"""Read-only Google authorization for a signed-in TrendPulse account."""
import base64
import hashlib
import json
import os
import re
import secrets
import time
from urllib.parse import urlencode

import requests
from cryptography.fernet import Fernet, InvalidToken
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect
from django.urls import reverse
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_variables
from django.views.decorators.http import require_GET, require_POST

from .models import YouTubeConnection

SCOPES = ("https://www.googleapis.com/auth/youtube.readonly",
          "https://www.googleapis.com/auth/yt-analytics.readonly")
AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
REVOKE = "https://oauth2.googleapis.com/revoke"
DATA = "https://www.googleapis.com/youtube/v3/"
PENDING = "youtube_pending"
UNAVAILABLE = "YouTube could not complete this request. Try again in a few minutes."
RECONNECT = "YouTube access has expired. Use Add channel and choose this channel again to renew access."


class YouTubeError(Exception):
    """Only user-safe messages belong here. Never forward provider errors or secrets."""


class Expired(YouTubeError):
    pass


def client():
    return {"client_id": os.getenv("GOOGLE_CLIENT_ID", "").strip(),
            "client_secret": os.getenv("GOOGLE_CLIENT_SECRET", "").strip()}


def configured():
    return all(client().values())


def callback_uri(request):
    return request.build_absolute_uri(reverse("youtube-callback"))


@sensitive_variables()
def google(url, *, token=None, params=None, data=None):
    try:
        if data is not None:
            response = requests.post(url, data=data, timeout=(4, 12), allow_redirects=False)
        else:
            response = requests.get(url, params=params, timeout=(4, 12), allow_redirects=False,
                                    headers={"Authorization": "Bearer " + token})
        if response.status_code == 401:
            raise Expired(RECONNECT)
        if response.status_code == 403:
            raise YouTubeError("YouTube denied access. Check the channel permissions or try again later.")
        payload = response.json()
    except (requests.RequestException, ValueError):
        raise YouTubeError(UNAVAILABLE) from None
    if not isinstance(payload, dict):
        raise YouTubeError(UNAVAILABLE)
    if response.status_code != 200 or "error" in payload:
        if payload.get("error") == "invalid_grant":
            raise Expired(RECONNECT)
        raise YouTubeError(UNAVAILABLE)
    return payload


def cipher(link):
    key = salted_hmac("trendpulse.youtube.tokens.v1", f"{link.user_id}:{link.channel_id}", algorithm="sha256")
    return Fernet(base64.urlsafe_b64encode(key.digest()))


@sensitive_variables()
def encode(link, tokens, previous_refresh=None):
    if "scope" in tokens and not set(SCOPES).issubset(str(tokens["scope"]).split()):
        raise YouTubeError("Allow both read-only permissions to view country rankings.")
    refresh = tokens.get("refresh_token") or previous_refresh
    access = tokens.get("access_token")
    lifetime = tokens.get("expires_in")
    if not access or not refresh or not isinstance(lifetime, int) or lifetime <= 0:
        raise YouTubeError("Google did not grant ongoing access. Connect again and approve both permissions.")
    payload = {"access": access, "refresh": refresh, "expires": time.time() + lifetime}
    return cipher(link).encrypt(json.dumps(payload).encode()).decode()


@sensitive_variables()
def credentials(link):
    try:
        return json.loads(cipher(link).decrypt(link.credentials.encode()))
    except (InvalidToken, ValueError):
        raise YouTubeError(RECONNECT) from None


@sensitive_variables()
def access_token(link, force=False):
    creds = credentials(link)
    if not force and creds["expires"] > time.time() + 90:
        return creds["access"]
    tokens = google(TOKEN, data={**client(), "grant_type": "refresh_token", "refresh_token": creds["refresh"]})
    encrypted = encode(link, tokens, creds["refresh"])
    # A concurrent disconnect or reconnect must not be undone by this refresh.
    record = YouTubeConnection.objects.filter(pk=link.pk, user_id=link.user_id, channel_id=link.channel_id)
    if not record.filter(credentials=link.credentials).update(credentials=encrypted):
        newer = record.first()
        if not newer:
            raise YouTubeError(RECONNECT)
        return credentials(newer)["access"]
    link.credentials = encrypted
    return tokens["access_token"]


@never_cache
@login_required
@require_POST
@sensitive_variables()
def connect(request):
    if not configured():
        return redirect("youtube-mine")
    uri = callback_uri(request)
    if not request.is_secure() and request.get_host().split(":")[0] not in ("localhost", "127.0.0.1"):
        messages.error(request, "Use HTTPS to connect your channel.")
        return redirect("youtube-mine")
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(64)
    request.session[PENDING] = {"user": request.user.pk, "state": state, "created": time.time(),
                                "verifier": verifier, "redirect_uri": uri}
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    params = {"client_id": client()["client_id"], "response_type": "code", "redirect_uri": uri,
              "state": state, "scope": " ".join(SCOPES), "access_type": "offline", "prompt": "select_account consent",
              "code_challenge_method": "S256", "code_challenge": challenge}
    return redirect(AUTH + "?" + urlencode(params))


@never_cache
@require_GET
@sensitive_variables()
def callback(request):
    # Never redirect a callback URL containing a code to a login form.
    pending = request.session.pop(PENDING, None)
    if (not configured() or not request.user.is_authenticated or not pending
            or pending["user"] != request.user.pk or not 0 <= time.time() - pending["created"] <= 600
            or pending["redirect_uri"] != callback_uri(request)
            or not constant_time_compare(pending["state"], request.GET.get("state", ""))):
        messages.error(request, "This connection request expired. Start again from My YouTube.")
    elif request.GET.get("error") or not request.GET.get("code"):
        messages.info(request, "Connection cancelled. Your channel was not linked.")
    else:
        try:
            tokens = google(TOKEN, data={**client(), "grant_type": "authorization_code",
                                       "code": request.GET["code"], "redirect_uri": pending["redirect_uri"],
                                       "code_verifier": pending["verifier"]})
            if not tokens.get("access_token"):
                raise YouTubeError(UNAVAILABLE)
            channels = google(DATA + "channels", token=tokens["access_token"], params={
                "mine": "true", "part": "snippet", "fields": "items(id,snippet(title))", "maxResults": 2,
            }).get("items", [])
            if len(channels) != 1 or not re.fullmatch(r"UC[\w-]{22}", channels[0].get("id", ""), re.ASCII):
                raise YouTubeError("Choose one Google or Brand Account with its own YouTube channel.")
            link = YouTubeConnection(user=request.user, channel_id=channels[0]["id"])
            title = channels[0].get("snippet", {}).get("title") or link.channel_id
            _, created = YouTubeConnection.objects.update_or_create(user=request.user, channel_id=link.channel_id, defaults={
                "channel_title": title[:200], "credentials": encode(link, tokens), "last_selected_at": timezone.now(),
            })
            if not created:
                messages.success(request, "This channel was already connected. Its access has been renewed.")
        except YouTubeError as exc:
            messages.error(request, str(exc) if not isinstance(exc, Expired) else "Please start the connection again.")
    response = redirect("youtube-mine")
    response["Referrer-Policy"] = "no-referrer"
    return response


@never_cache
@login_required
@require_POST
@sensitive_variables()
def disconnect(request):
    link = request.user.youtube_connections.filter(channel_id=request.POST.get("channel_id", "")).first()
    if link:
        request.session.pop(PENDING, None)
        link.delete()
        try:
            response = requests.post(REVOKE, data={"token": credentials(link)["refresh"]},
                                     timeout=(4, 10), allow_redirects=False)
            if response.status_code != 200:
                raise YouTubeError()
            messages.success(request, "Channel disconnected and Google access revoked.")
        except (requests.RequestException, YouTubeError):
            messages.warning(request, "Channel disconnected here. Remove TrendPulse in your Google Account connections too.")
    return redirect("youtube-mine")
