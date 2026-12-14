import csv
import math
from collections import Counter
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from ml.cohorts import MIN_GAIN, MULTIPLIER, growth_cohort


class Command(BaseCommand):
    help = "Export historical observations and auditable labels for a 24-hour view-growth experiment."

    def add_arguments(self, parser):
        parser.add_argument("--output", type=Path, required=True, help="A new CSV path.")
        parser.add_argument("--min-gain", type=int, default=MIN_GAIN)
        parser.add_argument("--multiplier", type=float, default=float(MULTIPLIER))

    def handle(self, *args, **options):
        gain, multiplier = options["min_gain"], options["multiplier"]
        if gain < 1 or not math.isfinite(multiplier) or multiplier <= 1:
            raise CommandError("Use a positive minimum view gain and a finite multiplier greater than one.")
        fields = ["snapshot","as_of","video_id","views","likes","comments","followup_at","followup_views",
                  "view_gain","growth_event","label_status","min_gain","multiplier"]
        counts = Counter()
        try:
            with options["output"].open("x", encoding="utf-8", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=fields)
                writer.writeheader()
                for row in growth_cohort(gain, multiplier):
                    writer.writerow({**row, "min_gain":gain, "multiplier":multiplier})
                    counts[row["label_status"]] += 1
        except FileExistsError:
            raise CommandError("The output path already exists. Choose a new file name.") from None
        self.stdout.write(f"Exported {sum(counts.values())} observations; {counts['labeled']} have measured labels.")
