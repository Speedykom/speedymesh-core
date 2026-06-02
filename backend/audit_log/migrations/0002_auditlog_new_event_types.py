from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('audit_log', '0001_initial'),
    ]

    operations = [
        migrations.AlterField(
            model_name='auditlog',
            name='event_type',
            field=models.CharField(
                choices=[
                    ('PIPELINE_CREATED', 'Pipeline Created'),
                    ('PIPELINE_DELETED', 'Pipeline Deleted'),
                    ('DATA_CONTRACT_CREATED', 'Data Contract Created'),
                    ('DATA_CONTRACT_DELETED', 'Data Contract Deleted'),
                    ('DATA_PRODUCT_CREATED', 'Data Product Created'),
                    ('DATA_PRODUCT_DELETED', 'Data Product Deleted'),
                    ('DATA_PRODUCT_DOWNLOADED', 'Data Product Downloaded'),
                    ('ACCESS_REQUEST_SUBMITTED', 'Access Request Submitted'),
                    ('ACCESS_REQUEST_APPROVED', 'Access Request Approved'),
                    ('ACCESS_REQUEST_REVOKED', 'Access Request Revoked'),
                    ('COMMENT_ADDED', 'Comment Added'),
                    ('ORGANIZATION_CREATED', 'Organisation Created'),
                    ('USER_INVITED', 'User Invited'),
                    ('USER_DISABLED', 'User Disabled'),
                    ('USER_ENABLED', 'User Re-enabled'),
                    ('USER_DELETED', 'User Deleted'),
                    ('INVITATION_ACCEPTED', 'Invitation Accepted'),
                ],
                db_index=True,
                max_length=50,
            ),
        ),
    ]
