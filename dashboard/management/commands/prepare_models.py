from django.core.management.base import BaseCommand
from django.conf import settings
from huggingface_hub import snapshot_download

class Command(BaseCommand):
    help = "Download the pinned public model weights used for local inference."
    def handle(self,*args,**kwargs):
        models = {"HuggingFaceTB/SmolLM2-135M-Instruct":"12fd25f77366fa6b3b4b768ec3050bf629380bac",
                  "sentence-transformers/all-MiniLM-L6-v2":"1110a243fdf4706b3f48f1d95db1a4f5529b4d41"}
        for repo,revision in models.items():
            snapshot_download(repo_id=repo,revision=revision,local_dir=settings.BASE_DIR/".models"/repo.split("/")[-1],
                              allow_patterns=["*.json","model.safetensors"],ignore_patterns=["*/*"])
            self.stdout.write(repo)

