"""Check that each Data Product's ``data_pipeline`` name resolves to one of its owner's Pipelines.

A product names its pipeline as text, sometimes with ``.hpl``. Pipeline names are unique per
owner only, so the name is resolved under the product's owner, with the same rule the lineage
view uses (``pipeline_stem``). ``audit_products`` reports what would not link; nothing here writes.
"""

from collections import defaultdict
from dataclasses import dataclass
from uuid import UUID

from django.core.exceptions import ValidationError

from data_lineage.hop_source import pipeline_stem
from pipeline.models import Pipeline

from . import legacy_columns
from .models import DataProduct

# The product has no pipeline to link: it is left without one.
EMPTY = "empty"
INVALID_NAME = "invalid_name"
NO_OWNER = "no_owner"
NOT_FOUND = "not_found"

# Two products name the same pipeline, and a pipeline can belong to one product only.
DUPLICATE = "duplicate"

# Text that means "no pipeline".
NO_PIPELINE = ("", "none")


@dataclass(frozen=True)
class Finding:
    product: str
    code: str
    detail: str = ""

    @property
    def blocking(self) -> bool:
        return self.code == DUPLICATE


def _owner_id(product):
    """The product's owner: the owner link, or before that link exists the owner member of the
    stored ``team`` JSON, which is what the link is filled from."""
    if product.owner_id is not None:
        return product.owner_id
    for member in product.team.get("members") or []:
        if isinstance(member, dict) and member.get("role") == "owner" and member.get("id"):
            try:
                return UUID(str(member["id"]))
            except ValueError:
                return None
    return None


def resolve_all():
    """``({product pk: pipeline pk}, findings)`` for every product, ordered by name.

    Reads the retained ``data_pipeline`` text and the owner, because that is what the products
    from before the pipeline link hold. It reads only columns the previous release has, so it runs
    before the deploy as well as after."""
    pipelines = {(p.owner_id, p.name): p.pk for p in Pipeline.objects.only("id", "owner_id", "name")}
    resolved, findings = {}, []
    by_pipeline = defaultdict(list)
    for product in legacy_columns.rows():
        raw = product.data_pipeline
        if (raw or "").strip().lower() in NO_PIPELINE:
            findings.append(Finding(product.name, EMPTY))
            continue
        stem = pipeline_stem(raw)
        owner_id = _owner_id(product)
        if stem is None:
            findings.append(Finding(product.name, INVALID_NAME, repr(raw)))
        elif owner_id is None:
            findings.append(Finding(product.name, NO_OWNER, repr(raw)))
        elif (owner_id, stem) not in pipelines:
            findings.append(Finding(product.name, NOT_FOUND, repr(raw)))
        else:
            pipeline_pk = pipelines[(owner_id, stem)]
            resolved[product.pk] = pipeline_pk
            by_pipeline[pipeline_pk].append((product.pk, product.name, stem))
    for shared in by_pipeline.values():
        if len(shared) > 1:
            names = ", ".join(name for _, name, _ in shared)
            for pk, name, stem in shared:
                resolved.pop(pk, None)
                findings.append(Finding(name, DUPLICATE, f"pipeline {stem!r} is also named by: {names}"))
    return resolved, findings


def audit_products():
    return resolve_all()[1]


OK = "ok"
UNLINKED = "unlinked"  # empty, "none"
TAKEN = "taken"


@dataclass(frozen=True)
class Lookup:
    code: str
    pipeline: object = None
    taken_by: str = ""


def lookup(owner_id, raw, exclude_product=None):
    """What ``raw`` (a ``data_pipeline`` name) is for ``owner_id``: ``OK`` with the pipeline,
    ``UNLINKED`` for an empty name or ``none``, ``INVALID_NAME``, ``NO_OWNER``, ``NOT_FOUND``, or
    ``TAKEN`` with the name of the product that has the pipeline (a pipeline belongs to one
    product only; ``exclude_product`` is the product being saved)."""
    if (raw or "").strip().lower() in NO_PIPELINE:
        return Lookup(UNLINKED)
    stem = pipeline_stem(raw)
    if stem is None:
        return Lookup(INVALID_NAME)
    if owner_id is None:
        return Lookup(NO_OWNER)
    try:
        pipeline = Pipeline.objects.filter(owner_id=owner_id, name=stem).first()
    except (ValueError, ValidationError):
        pipeline = None
    if pipeline is None:
        return Lookup(NOT_FOUND)
    holder = DataProduct.objects.filter(pipeline=pipeline).exclude(pk=getattr(exclude_product, "pk", None)).first()
    if holder is not None:
        return Lookup(TAKEN, taken_by=holder.name)
    return Lookup(OK, pipeline)
