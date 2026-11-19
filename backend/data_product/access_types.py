"""The three access types of a data product, and how far a merged one may reach.

`DataProduct.access_type` is a free text column, and the list views only
recognise these exact strings, so every path that writes it goes through
`ACCESS_TYPES` (SPEED-1441). The order is narrowest first: a product can only
move to the right (see "Access type transition guards" in views.py).
"""

import uuid

from django.core.exceptions import ValidationError

from data_lineage.hop_source import pipeline_stem
from data_product import legacy_columns
from data_product.models import DataProduct
from pipeline.models import Pipeline

PRIVATE = "private"
TEAM_ONLY = "teamonly"
PUBLIC = "public"

ACCESS_TYPES = (PRIVATE, TEAM_ONLY, PUBLIC)

# What a product starts as when the caller names none: the narrowest, because
# widening cannot be undone.
DEFAULT_ACCESS_TYPE = PRIVATE

_RULE = "A product made from a merge cannot be wider than the narrowest product it was built from"


def reach(access_type):
    """How far a product is shown: 0 for private, 2 for public.

    An unrecognised value (an older record) counts as private, so a source the
    rule cannot read never lets a merged product go wider.
    """
    return ACCESS_TYPES.index(access_type) if access_type in ACCESS_TYPES else 0


def _ceiling(sources):
    """The narrowest access type among `sources`, as recorded on `Pipeline.merged_from`.

    A source's current access type is used when the product still exists,
    because it can only have widened since the merge; a deleted source keeps
    the type recorded at merge time.
    """
    current = {
        str(product_id): access_type
        for product_id, access_type in DataProduct.objects.filter(
            id__in=[source["id"] for source in sources]
        ).values_list("id", "access_type")
    }
    return ACCESS_TYPES[min(reach(current.get(source["id"], source["access_type"])) for source in sources)]


def merged_access_ceiling(owner_id, pipeline_name):
    """The widest access type a product that runs `pipeline_name` may have.

    None when that pipeline is not one the caller merged. The sources come from
    the row the merge view wrote (`Pipeline.merged_from`), looked up by the
    caller's own id and the pipeline's name, so nothing the client says about
    where the data came from is trusted.

    `pipeline_name` is read the way the process view reads it: with or without
    the `.hpl` suffix, so `my-merge.hpl` is the pipeline `my-merge`, which is
    what actually runs. A name that is not a pipeline name has no ceiling.
    """
    stem = pipeline_stem(pipeline_name)
    if stem is None or not _is_uuid(owner_id):
        return None
    pipeline = Pipeline.objects.filter(owner_id=owner_id, name=stem).first()
    sources = (pipeline.merged_from if pipeline else None) or []
    return _ceiling(sources) if sources else None


def merged_access_error(owner_id, pipeline_name, access_type):
    """Why `access_type` is wider than a product merged into `pipeline_name` may be, or None."""
    ceiling = merged_access_ceiling(owner_id, pipeline_name)
    if ceiling is None or reach(access_type) <= reach(ceiling):
        return None
    return f"{_RULE} ({ceiling}); '{access_type}' is not allowed."


def merged_pipeline_access_error(owner_id, pipeline_name, merged_from):
    """Why a merge pipeline cannot be created under `pipeline_name`, or None.

    The product check cannot see a product made before its merge pipeline
    existed, so the merge is checked against the products already using the
    name: the owner's products whose `data_pipeline` resolves to `pipeline_name`.
    One of them wider than the narrowest of `merged_from` refuses the merge.

    What happens to such a product is a product decision. This refuses the
    pipeline, because an access type can only widen and so the product cannot
    be brought down to the ceiling; the caller can pick another name. To do
    something else, change what the caller of this function does with the
    answer, not the rule itself.
    """
    stem = pipeline_stem(pipeline_name)
    # A product resolves to a pipeline by its stem, so a name that is not its own stem is nobody's.
    if not merged_from or stem is None or stem != pipeline_name or not _is_uuid(owner_id):
        return None
    ceiling = _ceiling(merged_from)
    # Only a product from before the pipeline link can name a pipeline that does not exist yet, so
    # the retained name column is what is searched.
    wider = [
        product
        for product in DataProduct.objects.filter(
            id__in=legacy_columns.product_ids_naming(owner_id, pipeline_name)
        ).order_by("name")
        if _owned_by(product, owner_id) and reach(product.access_type) > reach(ceiling)
    ]
    if not wider:
        return None
    named = ", ".join(f"'{product.name}' ({product.access_type})" for product in wider)
    return f"{_RULE} ({ceiling}); your product {named} already uses the pipeline name '{pipeline_name}'."


def _is_uuid(value):
    """Whether `value` can be looked up as an owner id; a product's recorded owner is free text in older rows."""
    try:
        uuid.UUID(str(value))
    except ValueError:
        return False
    return True


def _owned_by(product, owner_id):
    try:
        return product.owner_key() == str(owner_id)
    except ValidationError:
        return False
