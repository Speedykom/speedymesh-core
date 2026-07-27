# Merge the two leaf nodes that otherwise cause
# "Conflicting migrations detected" (0012_merge_20260624_0000 was never
# folded into the 0013 merge). No schema changes.
from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("data_product", "0012_merge_20260624_0000"),
        ("data_product", "0013_merge_20260723_1752"),
    ]

    operations = []
