from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("access_request", "0002_alter_accessrequest_options_and_more"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            database_operations=[
                migrations.RunSQL(
                    sql=(
                        "ALTER TABLE access_request "
                        "ADD COLUMN IF NOT EXISTS response_notes text NOT NULL DEFAULT '';"
                    ),
                    reverse_sql=(
                        "ALTER TABLE access_request "
                        "DROP COLUMN IF EXISTS response_notes;"
                    ),
                ),
            ],
            state_operations=[
                migrations.AddField(
                    model_name="accessrequest",
                    name="response_notes",
                    field=models.TextField(
                        blank=True,
                        default="",
                        help_text=(
                            "Optional reviewer notes captured when an access request is decided."
                        ),
                    ),
                ),
            ],
        ),
    ]
