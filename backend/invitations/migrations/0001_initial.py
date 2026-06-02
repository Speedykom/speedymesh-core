import uuid
import secrets
import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name='UserInvitation',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('invited_email', models.EmailField(max_length=254)),
                ('inviter_id', models.CharField(max_length=255)),
                ('inviter_role', models.CharField(max_length=100)),
                ('invited_role', models.CharField(
                    choices=[
                        ('organization_admin', 'Organization Admin'),
                        ('team_admin', 'Team Admin'),
                        ('standard_user', 'Standard User'),
                    ],
                    max_length=100,
                )),
                ('token', models.CharField(max_length=64, unique=True)),
                ('status', models.CharField(
                    choices=[
                        ('pending', 'Pending'),
                        ('accepted', 'Accepted'),
                        ('expired', 'Expired'),
                        ('cancelled', 'Cancelled'),
                    ],
                    default='pending',
                    max_length=20,
                )),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('expires_at', models.DateTimeField(blank=True, null=True)),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
    ]
