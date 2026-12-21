from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("api", "0004_trendhistory")]
    operations = [
        migrations.CreateModel(
            name="CollectionSnapshot",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("captured_at", models.DateTimeField(unique=True)),
                ("videos", models.JSONField()),
                ("previous", models.ForeignKey(blank=True, null=True, on_delete=models.PROTECT, related_name="+", to="api.collectionsnapshot")),
            ],
            options={"ordering": ["-captured_at"]},
        ),
    ]
