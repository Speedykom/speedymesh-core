from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('audit_log', '0005_alter_auditlog_event_type_and_more'),
    ]

    operations = [
        migrations.AlterField(
            model_name='auditlog',
            name='event_type',
            field=models.CharField(choices=[('PIPELINE_CREATED', 'Pipeline Created'), ('PIPELINE_DELETED', 'Pipeline Deleted'), ('DATA_CONTRACT_CREATED', 'Data Contract Created'), ('DATA_CONTRACT_DELETED', 'Data Contract Deleted'), ('DATA_PRODUCT_CREATED', 'Data Product Created'), ('DATA_PRODUCT_DELETED', 'Data Product Deleted'), ('DATA_PRODUCT_DOWNLOADED', 'Data Product Downloaded'), ('ACCESS_REQUEST_SUBMITTED', 'Access Request Submitted'), ('ACCESS_REQUEST_APPROVED', 'Access Request Approved'), ('ACCESS_REQUEST_REVOKED', 'Access Request Revoked'), ('COMMENT_ADDED', 'Comment Added'), ('ORGANIZATION_CREATED', 'Organisation Created'), ('USER_INVITED', 'User Invited'), ('TEAM_CREATED', 'Team Created'), ('TEAM_ADMIN_INVITED', 'Team Admin Invited'), ('TEAM_ADMIN_ACCOUNT_ACTIVATED', 'Team Admin Account Activated'), ('USER_DEACTIVATED', 'User Deactivated'), ('USER_REACTIVATED', 'User Reactivated'), ('USER_DELETED', 'User Deleted'), ('INVITATION_ACCEPTED', 'Invitation Accepted'), ('CATALOG_VIEWED', 'Dataspace Catalog Viewed'), ('NEGOTIATION_REQUESTED', 'Dataspace Negotiation Requested'), ('NEGOTIATION_AGREED', 'Dataspace Negotiation Agreed'), ('NEGOTIATION_DECLINED', 'Dataspace Negotiation Declined'), ('TRANSFER_STARTED', 'Dataspace Transfer Started'), ('TRANSFER_COMPLETED', 'Dataspace Transfer Completed'), ('TRANSFER_FAILED', 'Dataspace Transfer Failed'), ('POLICY_VIOLATION_OBSERVED', 'Dataspace Policy Violation Observed'), ('ASSET_CATALOGUE_REGISTERED', 'Dataspace Asset Catalogue Registered'), ('ASSET_CATALOGUE_WITHDRAWN', 'Dataspace Asset Catalogue Withdrawn')], db_index=True, max_length=50),
        ),
    ]
