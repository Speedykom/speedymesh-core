from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('invitations', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='userinvitation',
            name='target_id',
            field=models.CharField(blank=True, max_length=255, null=True),
        ),
    ]
