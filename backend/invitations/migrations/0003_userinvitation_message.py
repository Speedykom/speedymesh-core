from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('invitations', '0002_userinvitation_target_id'),
    ]

    operations = [
        migrations.AddField(
            model_name='userinvitation',
            name='message',
            field=models.TextField(blank=True, null=True),
        ),
    ]
