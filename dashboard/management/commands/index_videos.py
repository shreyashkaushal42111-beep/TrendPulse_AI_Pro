from django.core.management.base import BaseCommand
from ml.vectors import build_index

class Command(BaseCommand):
    help = "Build or incrementally update the local semantic video index."

    def handle(self,*args,**kwargs):
        total,updated = build_index()
        self.stdout.write(f"{total} videos in collection; {updated} embeddings updated.")

