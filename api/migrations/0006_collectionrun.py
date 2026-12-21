from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("api", "0005_collectionsnapshot")]
    operations = [
        migrations.CreateModel(
            name="CollectionRun",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("key", models.CharField(max_length=100, unique=True)),
                ("next_step", models.CharField(default="collect", max_length=16)),
                ("include_digests", models.BooleanField(default=False)),
                ("fetched", models.PositiveIntegerField(default=0)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("last_error", models.CharField(blank=True, max_length=100)),
                ("snapshot", models.ForeignKey(blank=True, null=True, on_delete=models.PROTECT, to="api.collectionsnapshot")),
            ],
            options={"ordering": ["-updated_at"]},
        ),
    ]
