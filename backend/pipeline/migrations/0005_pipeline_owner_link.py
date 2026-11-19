"""Make ``Pipeline.owner_id`` a link to the Keycloak user mirror.

The column keeps its name, type, data and indexes, so the previous release reads and writes
it unchanged during a deploy overlap. Only a foreign key constraint is added, so the
migration first aborts, writing nothing, if any pipeline's owner has no ``users_user`` row
(``manage.py check_pipeline_owners`` reports the same list ahead of time).
"""

import django.db.models.deletion
from django.db import migrations, models


def require_mirrored_owners(apps, schema_editor):
    Pipeline = apps.get_model("pipeline", "Pipeline")
    User = apps.get_model("users", "User")

    known = set(User.objects.values_list("id", flat=True))
    problems = [
        f"{owner_id}: {name}"
        for owner_id, name in Pipeline.objects.order_by("owner_id", "name").values_list("owner_id", "name")
        if owner_id not in known
    ]
    if problems:
        raise RuntimeError(
            f"{len(problems)} pipeline(s) have an owner with no User row; fix them and run the migration again "
            "(see manage.py check_pipeline_owners):\n" + "\n".join(problems)
        )


ADD_CONSTRAINT = (
    "ALTER TABLE pipeline_pipeline ADD CONSTRAINT pipeline_pipeline_owner_id_fk_users_user_id "
    "FOREIGN KEY (owner_id) REFERENCES users_user (id) DEFERRABLE INITIALLY DEFERRED NOT VALID"
)
DROP_CONSTRAINT = "ALTER TABLE pipeline_pipeline DROP CONSTRAINT pipeline_pipeline_owner_id_fk_users_user_id"
VALIDATE_CONSTRAINT = "ALTER TABLE pipeline_pipeline VALIDATE CONSTRAINT pipeline_pipeline_owner_id_fk_users_user_id"


class Migration(migrations.Migration):
    dependencies = [
        ("users", "0002_user_missing_since"),
        ("pipeline", "0004_pipeline_merged_from"),
    ]

    operations = [
        migrations.RunPython(require_mirrored_owners, migrations.RunPython.noop),
        migrations.SeparateDatabaseAndState(
            database_operations=[
                migrations.RunSQL(ADD_CONSTRAINT, reverse_sql=DROP_CONSTRAINT),
                migrations.RunSQL(VALIDATE_CONSTRAINT, reverse_sql=migrations.RunSQL.noop),
            ],
            state_operations=[
                migrations.RemoveIndex(model_name="pipeline", name="pipeline_pi_owner_i_eb7da1_idx"),
                migrations.RemoveIndex(model_name="pipeline", name="pipeline_pi_owner_i_1c1635_idx"),
                migrations.AlterUniqueTogether(name="pipeline", unique_together=set()),
                migrations.AlterIndexTogether(name="pipeline", index_together=set()),
                migrations.RemoveField(model_name="pipeline", name="owner_id"),
                migrations.AddField(
                    model_name="pipeline",
                    name="owner",
                    field=models.ForeignKey(
                        db_column="owner_id",
                        default=None,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="pipelines",
                        to="users.user",
                    ),
                    preserve_default=False,
                ),
                migrations.AlterUniqueTogether(name="pipeline", unique_together={("owner", "name")}),
                migrations.AlterIndexTogether(name="pipeline", index_together={("owner", "name", "check_status")}),
                migrations.AddIndex(
                    model_name="pipeline",
                    index=models.Index(fields=["owner", "name"], name="pipeline_pi_owner_i_eb7da1_idx"),
                ),
                migrations.AddIndex(
                    model_name="pipeline",
                    index=models.Index(fields=["owner", "-created"], name="pipeline_pi_owner_i_1c1635_idx"),
                ),
            ],
        ),
    ]
