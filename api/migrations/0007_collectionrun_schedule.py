from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("api", "0006_collectionrun")]
    operations = [
        migrations.AddField(
            model_name="collectionrun", name="scheduled_attempts",
            field=models.PositiveSmallIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="collectionrun", name="retry_after",
            field=models.DateTimeField(null=True, blank=True),
        ),
    ]
