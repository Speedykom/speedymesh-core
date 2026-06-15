from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("audit_log", "0002_auditlog_new_event_types"),
    ]

    operations = [
        migrations.AddField(
            model_name="auditlog",
            name="source_event_id",
            field=models.CharField(
                blank=True,
                help_text="External event identifier used to deduplicate imported audit events.",
                max_length=128,
                null=True,
                unique=True,
            ),
        ),
        migrations.AlterField(
            model_name="auditlog",
            name="event_type",
            field=models.CharField(
                choices=[
                    ("PIPELINE_CREATED", "Pipeline Created"),
                    ("PIPELINE_DELETED", "Pipeline Deleted"),
                    ("DATA_CONTRACT_CREATED", "Data Contract Created"),
                    ("DATA_CONTRACT_DELETED", "Data Contract Deleted"),
                    ("DATA_PRODUCT_CREATED", "Data Product Created"),
                    ("DATA_PRODUCT_DELETED", "Data Product Deleted"),
                    ("DATA_PRODUCT_DOWNLOADED", "Data Product Downloaded"),
                    ("ACCESS_REQUEST_SUBMITTED", "Access Request Submitted"),
                    ("ACCESS_REQUEST_APPROVED", "Access Request Approved"),
                    ("ACCESS_REQUEST_REVOKED", "Access Request Revoked"),
                    ("COMMENT_ADDED", "Comment Added"),
                    ("ORGANIZATION_CREATED", "Organisation Created"),
                    ("USER_INVITED", "User Invited"),
                    ("USER_DISABLED", "User Disabled"),
                    ("USER_ENABLED", "User Re-enabled"),
                    ("USER_DELETED", "User Deleted"),
                    ("INVITATION_ACCEPTED", "Invitation Accepted"),
                    ("CATALOG_VIEWED", "Dataspace Catalog Viewed"),
                    ("NEGOTIATION_REQUESTED", "Dataspace Negotiation Requested"),
                    ("NEGOTIATION_AGREED", "Dataspace Negotiation Agreed"),
                    ("NEGOTIATION_DECLINED", "Dataspace Negotiation Declined"),
                    ("TRANSFER_STARTED", "Dataspace Transfer Started"),
                    ("TRANSFER_COMPLETED", "Dataspace Transfer Completed"),
                    ("TRANSFER_FAILED", "Dataspace Transfer Failed"),
                    ("POLICY_VIOLATION_OBSERVED", "Dataspace Policy Violation Observed"),
                    ("ASSET_CATALOGUE_REGISTERED", "Dataspace Asset Catalogue Registered"),
                    ("ASSET_CATALOGUE_WITHDRAWN", "Dataspace Asset Catalogue Withdrawn"),
                ],
                db_index=True,
                max_length=50,
            ),
        ),
        migrations.AlterField(
            model_name="auditlog",
            name="resource_type",
            field=models.CharField(
                choices=[
                    ("pipeline", "Pipeline"),
                    ("data_contract", "Data Contract"),
                    ("data_product", "Data Product"),
                    ("access_request", "Access Request"),
                    ("comment", "Comment"),
                    ("organization", "Organisation"),
                    ("user", "User"),
                    ("dataspace", "Dataspace"),
                ],
                db_index=True,
                max_length=50,
            ),
        ),
    ]
