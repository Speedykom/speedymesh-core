from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('invitations', '0003_userinvitation_message'),
    ]

    operations = [
        migrations.AddField(
            model_name='userinvitation',
            name='language',
            field=models.CharField(default='EN', max_length=2),
        ),
    ]
