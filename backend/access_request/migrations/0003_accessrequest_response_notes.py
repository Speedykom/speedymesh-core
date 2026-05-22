from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('access_request', '0002_alter_accessrequest_options_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='accessrequest',
            name='response_notes',
            field=models.TextField(
                blank=True,
                default='',
                help_text='Optional notes added by the approver/decliner when making a decision.',
            ),
        ),
    ]
