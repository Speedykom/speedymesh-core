import re
import sys

from django.db import migrations

# Frozen copy of how a product's pipeline name is turned into a pipeline file stem
# (``data_lineage.hop_source.pipeline_stem`` when this was written). Published migrations
# must not import live runtime code, so history cannot change with it.
# ``manage.py check_data_product_pipelines`` reports the same problems ahead of time.
_PIPELINE_STEM = re.compile(r"^[A-Za-z0-9._-]{1,116}$")
NO_PIPELINE = ("", "none")


def _stem(name):
    if not isinstance(name, str):
        return None
    stem = name.strip().removesuffix(".hpl")
    return stem if _PIPELINE_STEM.match(stem) else None


def link_pipelines(apps, schema_editor):
    DataProduct = apps.get_model("data_product", "DataProduct")
    Pipeline = apps.get_model("pipeline", "Pipeline")

    pipelines = {(owner_id, name): pk for pk, owner_id, name in Pipeline.objects.values_list("id", "owner_id", "name")}

    by_pipeline = {}
    skipped = []
    for product in DataProduct.objects.only("id", "name", "data_pipeline", "owner").order_by("name").iterator():
        if (product.data_pipeline or "").strip().lower() in NO_PIPELINE:
            continue
        stem = _stem(product.data_pipeline)
        # Empty, unresolvable and ownerless names stay unlinked; they are not an error.
        if stem is None or product.owner_id is None:
            skipped.append(product.name)
            continue
        pipeline_pk = pipelines.get((product.owner_id, stem))
        if pipeline_pk is None:
            skipped.append(product.name)
        else:
            by_pipeline.setdefault(pipeline_pk, []).append((product.pk, product.name, stem))

    # Nothing is written unless every pipeline has at most one product.
    shared = {pk: products for pk, products in by_pipeline.items() if len(products) > 1}
    if shared:
        lines = [
            f"pipeline {products[0][2]!r} is named by: {', '.join(name for _, name, _ in products)}"
            for products in shared.values()
        ]
        raise RuntimeError(
            f"{len(shared)} pipeline(s) are named by several data products, and a pipeline can belong to one "
            "product only; fix them and run the migration again "
            "(see manage.py check_data_product_pipelines):\n" + "\n".join(sorted(lines))
        )

    for pipeline_pk, ((product_pk, _, _),) in by_pipeline.items():
        DataProduct.objects.filter(pk=product_pk).update(pipeline_fk_id=pipeline_pk)

    if skipped:
        sys.stdout.write(
            f"\n  {len(skipped)} data product(s) left without a pipeline, because their name matches none of "
            f"their owner's: {', '.join(sorted(skipped))}\n"
        )


class Migration(migrations.Migration):
    dependencies = [
        ("data_product", "0031_dataproduct_pipeline_link"),
    ]

    operations = [
        migrations.RunPython(link_pipelines, migrations.RunPython.noop),
    ]
