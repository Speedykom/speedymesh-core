from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('dashboard', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='MonthlyOrgSnapshot',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('org_id', models.CharField(max_length=255)),
                ('year', models.PositiveSmallIntegerField()),
                ('month', models.PositiveSmallIntegerField()),
                ('team_count', models.PositiveIntegerField(default=0)),
                ('member_count', models.PositiveIntegerField(default=0)),
                ('invitation_count', models.PositiveIntegerField(default=0)),
            ],
            options={
                'db_table': 'monthly_org_snapshot',
                'ordering': ['org_id', 'year', 'month'],
                'unique_together': {('org_id', 'year', 'month')},
            },
        ),
    ]
