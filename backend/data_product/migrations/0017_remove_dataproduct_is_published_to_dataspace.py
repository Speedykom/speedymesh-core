import uuid

from django.db import migrations

# Canonical meaning of the dropped boolean, as maintained by the (now removed)
# data_product.signals._sync_published_flag: is_published_to_dataspace is True
# iff at least one APPROVED publication exists for the product. Both functions
# below have to agree with that, or the round trip silently rewrites data.
_APPROVED = "approved"

# use raw SQL to access the legacy table without depending on the dataspace app being installed


def _preserve_orphan_publication_flags(apps, schema_editor):
    """Give every flag-only product an APPROVED publication row to stand in for
    the boolean we are about to drop.

    A product with the flag set but no publication row would otherwise read as
    unpublished the moment the column is gone, because every remaining reader
    (data_lineage.lineage, the dataspace endpoints) derives publication state
    from APPROVED rows. The stand-in row is therefore APPROVED -- PENDING_APPROVAL
    would preserve the row but invert the state.

    It is created UNLISTED: preserving the boolean must not fabricate a public
    catalogue entry, and DataspaceAssetsView lists APPROVED + LISTED only.
    A product whose flag was set while a non-approved publication existed is
    deliberately left alone: the signal could never have produced that state,
    so the flag was stale and deriving from APPROVED rows is the correct fix.
    """
    with schema_editor.connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT id FROM dataproduct_dataproduct
            WHERE is_published_to_dataspace = TRUE
              AND id NOT IN (SELECT data_product_id FROM dataproduct_dataspacepublication)
            """
        )
        orphan_ids = [row[0] for row in cursor.fetchall()]
        for data_product_id in orphan_ids:
            cursor.execute(
                """
                INSERT INTO dataproduct_dataspacepublication
                    (dataspace_id, asset_id, published_at, status, policy_template_ref,
                     policy_content, visibility, data_product_id)
                VALUES ('', %s, NOW(), %s, '', '{}', 'unlisted', %s)
                """,
                [str(uuid.uuid4()), _APPROVED, data_product_id],
            )


def _derive_is_published_to_dataspace(apps, schema_editor):
    """Rebuild the boolean from APPROVED publications when migrating backwards.

    Filtering on status is what makes this the inverse of the forward function:
    counting any publication row would mark a product with only PENDING_APPROVAL
    or REVOKED publications as published, which the signal never did.
    """
    with schema_editor.connection.cursor() as cursor:
        cursor.execute(
            """
            UPDATE dataproduct_dataproduct
            SET is_published_to_dataspace = (
                id IN (
                    SELECT data_product_id FROM dataproduct_dataspacepublication
                    WHERE status = %s
                )
            )
            """,
            [_APPROVED],
        )


class Migration(migrations.Migration):
    dependencies = [
        ("data_product", "0016_move_dataspace_models_to_dataspace_app"),
    ]

    operations = [
        migrations.RunPython(_preserve_orphan_publication_flags, _derive_is_published_to_dataspace),
        migrations.RemoveField(
            model_name="dataproduct",
            name="is_published_to_dataspace",
        ),
    ]
