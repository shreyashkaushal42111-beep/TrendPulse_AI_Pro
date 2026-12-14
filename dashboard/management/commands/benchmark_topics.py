import json

from django.core.management.base import BaseCommand, CommandError

from ml.topic_benchmark import HORIZONS, recent_collections, topic_benchmark


class Command(BaseCommand):
    help = "Report dated walk-forward share errors and follow-up coverage for selected keywords."

    def add_arguments(self, parser):
        parser.add_argument("--topic", action="append", required=True, help="Repeat to compare keywords.")
        parser.add_argument("--hours", type=int, choices=HORIZONS, help="Default includes both horizons.")

    def handle(self, *args, **options):
        keywords = list(dict.fromkeys(word.strip() for word in options["topic"]))
        if not all(keywords):
            raise CommandError("Supply a keyword with each --topic.")
        samples = recent_collections()
        horizons = (options["hours"],) if options["hours"] else HORIZONS
        reports = [topic_benchmark(word, hours, samples) for word in keywords for hours in horizons]
        self.stdout.write(json.dumps(reports, default=lambda dt: dt.isoformat(), indent=2, ensure_ascii=False))
