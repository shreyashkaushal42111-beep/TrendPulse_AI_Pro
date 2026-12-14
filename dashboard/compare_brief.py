"""Validate an explicit search request against server-owned brief evidence."""
from django import forms

from ml.comparison import METRICS, video_choices


class ComparisonForm(forms.Form):
    source = forms.TypedChoiceField(coerce=int, label="Saved video")
    query = forms.CharField(min_length=2, max_length=120, label="Search for other videos",
                            widget=forms.TextInput(attrs={"placeholder": "Title, topic or channel"}))
    metric = forms.ChoiceField(choices=tuple(METRICS.items()), label="Compare by")

    def __init__(self, parent, data=None):
        super().__init__(data)
        self.parent = parent
        self.fields["source"].choices = [
            (i, f"[{i}] {s['label'][:80]} · {s['observed'][:10]}")
            for i, s in video_choices(parent.result.get("sources", []))
        ]

    def clean_query(self):
        query = " ".join(self.cleaned_data["query"].split())
        if not any(ch.isalnum() for ch in query):
            raise forms.ValidationError("Include a title keyword or channel name.")
        return query

    def inputs(self):
        spec = {**self.cleaned_data, "parent_id": self.parent.pk}
        title = self.parent.result["sources"][spec["source"] - 1]["label"]
        question = f"{METRICS[spec['metric']]} · {title[:120]} vs {spec['query']}"
        return question, spec
