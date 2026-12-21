from django.core.management.base import BaseCommand
from ml.research import ranked
from ml.forecast import forecast

class Command(BaseCommand):
    help = "Run a small reproducible retrieval and time-series diagnostic on explicit fixtures."
    def handle(self,*args,**kwargs):
        docs = [("electric vehicle battery charging","ev"),("cricket world cup highlights","cricket"),
                ("handmade ceramic coffee mug","ceramics"),("space telescope galaxy images","space")]
        cases = [("battery charging","ev"),("world cup","cricket"),("ceramic mug","ceramics"),("galaxy telescope","space")]
        hits = sum(ranked(q,docs)[:1]==[expected] for q,expected in cases)
        self.stdout.write(f"Lexical retrieval fixture hit@1: {hits}/{len(cases)}")
        for label,counts in (("flat",[7]*12),("growth",list(range(1,13)))):
            self.stdout.write(f"{label} synthetic series: {forecast(counts)}")

