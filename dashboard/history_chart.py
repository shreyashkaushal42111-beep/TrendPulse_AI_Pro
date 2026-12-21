from datetime import timedelta

from django.core.paginator import Paginator
from django.utils import timezone


def history_context(request, series, date_field, metrics):
    """Use the same filtered records for the chart and its paginated data table."""
    metric = request.GET.get("metric")
    if metric not in metrics:
        metric = next(iter(metrics))
    window = request.GET.get("window", "all")
    if window not in {"7", "30", "all"}:
        window = "all"
    latest = series.order_by("-" + date_field, "-pk").values_list(date_field, flat=True).first()
    if latest and window != "all":
        series = series.filter(**{date_field + "__gte": latest - timedelta(days=int(window))})
    series = series.order_by(date_field, "pk")
    # Bound the client payload. Older records are still accessible in the table.
    latest_rows = list(series.reverse().values_list(date_field, metric)[:250])
    chart = [{"time": moment.isoformat(), "label": timezone.localtime(moment).strftime("%d %b %Y, %H:%M %Z"),
              "value": value} for moment, value in reversed(latest_rows)]
    return {"items": Paginator(series.reverse(), 4).get_page(request.GET.get("page")),
            "chart": chart, "window": window, "metric": metric, "metrics": metrics,
            "metric_label": metrics[metric]}
