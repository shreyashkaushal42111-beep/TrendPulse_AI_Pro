from datetime import timezone as datetime_timezone


INTERVAL_HOURS = 6
RETRY_MINUTES = (10, 30, 60)
MAX_ATTEMPTS = len(RETRY_MINUTES) + 1
KEY_PREFIX = "youtube-in-6h-"


def current_slot(now):
    utc = now.astimezone(datetime_timezone.utc)
    start = utc.replace(hour=utc.hour - utc.hour % INTERVAL_HOURS, minute=0, second=0, microsecond=0)
    return start, KEY_PREFIX + start.strftime("%Y%m%dT%HZ")
