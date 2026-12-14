from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0001_initial"), ("api", "0005_collectionsnapshot")]
    operations = [
        migrations.AddField(model_name="researchbrief", name="digest_date",
                            field=models.DateField(blank=True, null=True)),
        migrations.AddField(model_name="researchbrief", name="digest_topic",
                            field=models.ForeignKey(blank=True, null=True, on_delete=models.SET_NULL, to="api.trend")),
        migrations.AddConstraint(model_name="researchbrief",
                                 constraint=models.UniqueConstraint(fields=("user", "digest_date", "digest_topic"),
                                                                    name="unique_daily_topic_digest")),
    ]
