from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="GISEmbedGrant",
            fields=[
                ("grant_id", models.UUIDField(editable=False, primary_key=True, serialize=False)),
                ("sub_hash", models.CharField(db_index=True, max_length=64)),
                ("subject", models.CharField(max_length=255)),
                ("map_id", models.UUIDField()),
                ("expires_at", models.DateTimeField(db_index=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
            ],
            options={"db_table": "gis_embed_grant"},
        ),
    ]
