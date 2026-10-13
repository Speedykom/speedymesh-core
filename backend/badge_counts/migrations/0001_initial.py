from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="BadgeSeen",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("user_id", models.CharField(help_text="Keycloak user ID (sub).", max_length=255)),
                (
                    "place",
                    models.CharField(
                        choices=[
                            ("requests_received", "Access requests received"),
                            ("requests_mine", "My access request answers"),
                            ("products_team", "New team data products"),
                            ("products_granted", "Newly granted data products"),
                        ],
                        max_length=40,
                    ),
                ),
                ("seen_at", models.DateTimeField()),
            ],
            options={
                "db_table": "badge_counts_seen",
                "constraints": [
                    models.UniqueConstraint(fields=("user_id", "place"), name="unique_badge_seen_per_user_place")
                ],
            },
        ),
    ]
