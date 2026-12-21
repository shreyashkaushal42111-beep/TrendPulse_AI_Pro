import os
from functools import lru_cache
from pathlib import Path
from threading import Lock
from django.conf import settings

MODEL_ID = "HuggingFaceTB/SmolLM2-135M-Instruct"
INFERENCE_LOCK = Lock()

@lru_cache(maxsize=1)
def load_model():
    folder = Path(os.environ.get("TRENDPULSE_MODEL_DIR", settings.BASE_DIR / ".models" / "SmolLM2-135M-Instruct"))
    if not (folder / "model.safetensors").is_file():
        raise FileNotFoundError("Local model weights are unavailable")
    from transformers import AutoModelForCausalLM, AutoTokenizer
    import torch
    torch.set_num_threads(min(torch.get_num_threads(),4))
    tokenizer = AutoTokenizer.from_pretrained(folder, local_files_only=True)
    model = AutoModelForCausalLM.from_pretrained(folder, local_files_only=True).eval()
    return tokenizer, model

def suggest(messages, options):
    """Constrain generation to evidence-linked action sentences by sequence log likelihood."""
    with INFERENCE_LOCK:
        tokenizer, model = load_model()
    import torch
    with INFERENCE_LOCK, torch.inference_mode():
        prompt = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        inputs = tokenizer(prompt, return_tensors="pt", truncation=True, max_length=1600)
        scores = []
        for option in options:
            suffix = tokenizer(option,add_special_tokens=False,return_tensors="pt").input_ids
            tokens = torch.cat((inputs.input_ids,suffix),dim=1)
            logits = model(input_ids=tokens).logits[:,inputs.input_ids.shape[1]-1:-1]
            scores.append(float(logits.log_softmax(-1).gather(-1,suffix.unsqueeze(-1)).mean()))
        return options[scores.index(max(scores))]

