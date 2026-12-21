from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0002_digest_identity")]
    operations = [
        migrations.AddField(
            model_name="researchbrief", name="parent",
            field=models.ForeignKey("self", related_name="followups", null=True, blank=True,
                                    on_delete=models.SET_NULL),
        )
    ]
