# Align DataspaceTransfer with the Adapter API contract (transfer and conformance rules):
# contract state machine (PROVISIONING/FAILED), resource fields, and idempotency key.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('data_product', '0011_dataspacetransfer_unique_active_consumer_pid'),
    ]

    operations = [
        # Drop the DSP-era constraint and fields.
        migrations.RemoveConstraint(
            model_name='dataspacetransfer',
            name='unique_active_consumer_pid',
        ),
        migrations.RemoveField(model_name='dataspacetransfer', name='consumer_pid'),
        migrations.RemoveField(model_name='dataspacetransfer', name='format'),
        migrations.RemoveField(model_name='dataspacetransfer', name='callback_address'),
        migrations.RemoveField(model_name='dataspacetransfer', name='error_reasons'),

        # Contract request fields.
        migrations.AddField(
            model_name='dataspacetransfer',
            name='consumer_did',
            field=models.CharField(default='', max_length=512),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name='dataspacetransfer',
            name='data_plane',
            field=models.CharField(
                choices=[('HTTP-PULL', 'Http Pull'), ('HTTP-PUSH', 'Http Push'),
                         ('S3', 'S3'), ('FHIR-PUSH', 'Fhir Push')],
                default='HTTP-PULL', max_length=20,
            ),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name='dataspacetransfer',
            name='target',
            field=models.JSONField(default=dict),
        ),
        migrations.AddField(
            model_name='dataspacetransfer',
            name='options',
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name='dataspacetransfer',
            name='idempotency_key',
            field=models.UUIDField(blank=True, null=True, unique=True),
        ),

        # Contract status fields.
        migrations.AddField(
            model_name='dataspacetransfer',
            name='bytes_transferred',
            field=models.BigIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='dataspacetransfer',
            name='error_reason',
            field=models.TextField(blank=True, default=''),
        ),
        migrations.AddField(
            model_name='dataspacetransfer',
            name='error_occurred_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='dataspacetransfer',
            name='started_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='dataspacetransfer',
            name='completed_at',
            field=models.DateTimeField(blank=True, null=True),
        ),

        # New state choices (app-level; no SQL change).
        migrations.AlterField(
            model_name='dataspacetransfer',
            name='state',
            field=models.CharField(
                choices=[('REQUESTED', 'Requested'), ('PROVISIONING', 'Provisioning'),
                         ('STARTED', 'Started'), ('COMPLETED', 'Completed'),
                         ('FAILED', 'Failed'), ('TERMINATED', 'Terminated')],
                default='REQUESTED', max_length=20,
            ),
        ),
    ]
