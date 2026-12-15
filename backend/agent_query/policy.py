"""What the data owner lets an assistant read of one product (SPEED-1992, RFC 0012).

One call, ``resolve_policy(product)``, answers every question the query tools
and later features ask, and it fails closed: no active governing contract, a
contract whose ``agentAccess`` is not ``allowed``, a malformed ``agentQuery`` or
a tag lookup that raises all end in level ``denied`` and, for the column rule,
"sensitive". Nothing here is cached; the caller resolves it on every call.

Level (``speedymesh.agentQuery`` on the governing contract), only while agent
access to the product is allowed (``ProductPolicy.agent_access``, gate 7)::

    denied      schema only (default; also for anything malformed)
    aggregates  schema, profile and aggregate
    rows        also row-level query

Columns. Each contract column is ``visible``, ``masked`` or ``hidden``:

* the owner's ``speedymesh.agentColumn`` on the schema property wins;
* otherwise a product tagged ``pii``, ``personal``, ``sensitive`` or
  ``confidential`` (``SENSITIVE_TAGS``) hides every column, and so does a column
  that is itself tagged or classified that way, so a new column of a sensitive
  product is never exposed by default;
* otherwise the column is visible.

A hidden column is never listed, granted, selected, filtered, grouped or sorted;
it is indistinguishable from a column that does not exist. A masked column is
listed and returned as ``MASK`` but cannot be filtered, grouped, sorted or
aggregated.

Sensitive products are capped (SPEED-2309). Two allowed answers can be subtracted
to reveal one person's value (SPEED-2178), so until that lands a sensitive product
resolves to ``denied`` whatever the contract says: the schema works, nothing else.
The small-group and min/max rules below apply again once the cap is lifted.

Small groups. On a sensitive product an aggregate drops every group in which any
aggregated column has fewer than ``min_group_size`` non-null values (10, or the
owner's higher ``speedymesh.agentMinGroupSize``). The answer does not say how
many groups were dropped.
"""

import logging
from dataclasses import dataclass, field
from typing import Iterable, Sequence

from data_contract.agent_query import (
    DEFAULT_MIN_GROUP_SIZE,
    LEVEL_AGGREGATES,
    LEVEL_DENIED,
    LEVEL_ROWS,
    QUERY_LEVELS,
    agent_query_value,
    column_visibility_value,
    min_group_size_value,
)
from data_product.agent_access_policy import agent_access_allowed
from data_product.models import AgentAccessContractBinding

logger = logging.getLogger(__name__)

#: Product tags (case-insensitive) that switch on the strict default: the preview's
#: tags (``pii``, ``sensitive``, ``confidential``) plus ``personal`` of RFC 0012.
SENSITIVE_TAGS = ("pii", "sensitive", "confidential", "personal")
#: Column-level tags and classifications with the same effect.
SENSITIVE_COLUMN_MARKERS = frozenset(SENSITIVE_TAGS) | {"restricted", "secret"}

VISIBLE = "visible"
MASKED = "masked"
HIDDEN = "hidden"
#: What a masked column returns instead of its value.
MASK = "****"

# The tools (actions) and the lowest level each needs.
ACTION_SCHEMA = "schema"
ACTION_PROFILE = "profile"
ACTION_AGGREGATE = "aggregate"
ACTION_QUERY = "query"
MINIMUM_LEVEL = {
    ACTION_SCHEMA: LEVEL_DENIED,
    ACTION_PROFILE: LEVEL_AGGREGATES,
    ACTION_AGGREGATE: LEVEL_AGGREGATES,
    ACTION_QUERY: LEVEL_ROWS,
}
_RANK = {level: rank for rank, level in enumerate(QUERY_LEVELS)}


def level_allows(level: str, action: str) -> bool:
    """Whether ``level`` is enough for ``action``. An unknown level or action is not."""
    if level not in _RANK or action not in MINIMUM_LEVEL:
        return False
    return _RANK[level] >= _RANK[MINIMUM_LEVEL[action]]


#: Whether a sensitive product is cut to ``denied`` (SPEED-2309).
SENSITIVE_CAP = True
#: The message and the hint when the sensitive-product cap, not the owner, refused.
CAP_MESSAGE = "Sensitive data products are closed to assistants."
CAP_HINT = "Sensitive data products are closed to assistants until protection against combined answers is in place."
#: Audit value of ``refused_by`` for a refusal that comes from the cap.
REFUSED_BY_CAP = "sensitive_cap"


def level_hint(level: str) -> str:
    """What the owner allows, in the words of the ``AGENT_QUERY_LEVEL_DENIED`` hint."""
    if level == LEVEL_AGGREGATES:
        return "The owner allows aggregates only."
    if level == LEVEL_ROWS:
        return "The owner allows rows."
    return "The owner does not allow agents to query this data product."


@dataclass(frozen=True)
class ContractColumn:
    name: str
    #: The contract's own type word (ODCS ``logicalType``); display only, the live type decides the query.
    logical_type: str | None
    visibility: str


@dataclass(frozen=True)
class ProductPolicy:
    """The owner's rules for one product, as of the moment ``resolve_policy`` ran."""

    product_id: str
    table: str
    level: str
    sensitive: bool
    min_group_size: int
    columns: tuple[ContractColumn, ...] = field(default_factory=tuple)
    #: Gate 7 for this product: the governing contract is active and says ``agentAccess: allowed``.
    #: Without it nothing is allowed, not even the schema.
    agent_access: bool = False
    #: The owner's level would have allowed more than the schema, but the product is sensitive, so the
    #: level was cut to ``denied`` (SPEED-2309).
    capped: bool = False
    #: The level the contract sets, before the cap. Empty means ``level`` is it.
    owner_level: str = ""

    @property
    def suppresses_small_groups(self) -> bool:
        return self.sensitive

    def column(self, name: object) -> ContractColumn | None:
        return next((c for c in self.columns if c.name == name), None)

    def visible(self) -> list[ContractColumn]:
        return [c for c in self.columns if c.visibility == VISIBLE]

    def masked(self) -> list[ContractColumn]:
        return [c for c in self.columns if c.visibility == MASKED]

    def allows(self, action: str) -> bool:
        return self.agent_access and level_allows(self.level, action)

    def cap_refuses(self, action: str) -> bool:
        """Whether the cap, not the owner, is what refuses ``action``: the owner's level would allow it."""
        return self.capped and level_allows(self.owner_level or self.level, action)


def denied_policy(product_id: object, table: object = "") -> ProductPolicy:
    return ProductPolicy(str(product_id), str(table), LEVEL_DENIED, True, DEFAULT_MIN_GROUP_SIZE)


def is_sensitive_product(product) -> bool:
    """Whether the product is tagged personal, sensitive or confidential. A failed lookup counts as sensitive."""
    try:
        names = list(product.tags.values_list("name", flat=True))
    except Exception:
        logger.exception(
            "Could not read the tags of product %s for agent queries; treating it as sensitive", product.pk
        )
        return True
    return any(isinstance(n, str) and n.strip().lower() in SENSITIVE_TAGS for n in names)


def _schema_objects(schema: object) -> list[dict]:
    items = schema if isinstance(schema, list) else [schema]
    return [item for item in items if isinstance(item, dict)]


def _table_object(schema: object, table: str) -> dict | None:
    """The contract schema object that describes the product's table.

    The one named like the table; failing that the only object. Several objects
    and none named like the table is ambiguous, so the product has no columns.
    """
    objects = _schema_objects(schema)
    named = [o for o in objects if o.get("name") == table]
    if len(named) == 1:
        return named[0]
    return objects[0] if len(objects) == 1 and not named else None


def _marked_sensitive(prop: dict) -> bool:
    words: list[object] = [prop.get("classification")]
    tags = prop.get("tags")
    if isinstance(tags, list):
        words.extend(tags)
    elif isinstance(tags, str):
        words.append(tags)
    return any(isinstance(w, str) and w.strip().lower() in SENSITIVE_COLUMN_MARKERS for w in words)


def contract_columns(schema: object, table: str, *, product_sensitive: bool) -> tuple[ContractColumn, ...]:
    """The columns of the contract's table with their visibility, in contract order.

    A property without a usable name, or named twice, is left out: ambiguity is
    never exposed. Hostile names survive this step (the quoting path decides later).
    """
    table_object = _table_object(schema, table)
    properties = table_object.get("properties") if table_object else None
    if not isinstance(properties, list):
        return ()
    seen: set[str] = set()
    duplicates: set[str] = set()
    for prop in properties:
        name = prop.get("name") if isinstance(prop, dict) else None
        if isinstance(name, str):
            (duplicates if name in seen else seen).add(name)
    columns = []
    for prop in properties:
        if not isinstance(prop, dict):
            continue
        name = prop.get("name")
        if not isinstance(name, str) or not name or name in duplicates:
            continue
        explicit = column_visibility_value(prop.get("customProperties"))
        default = HIDDEN if product_sensitive or _marked_sensitive(prop) else VISIBLE
        logical_type = prop.get("logicalType")
        columns.append(
            ContractColumn(
                name=name,
                logical_type=logical_type if isinstance(logical_type, str) else None,
                visibility=explicit or default,
            )
        )
    return tuple(columns)


def resolve_policy(product) -> ProductPolicy:
    """The owner's policy for ``product``, evaluated now and failing closed.

    The level is ``denied`` unless the product's governing contract exists, is
    active, says ``agentAccess: allowed`` for the same owner (gate 7,
    ``data_product.agent_access_policy``) and carries a valid
    ``speedymesh.agentQuery``. A sensitive product is always ``denied`` (SPEED-2309).
    """
    table = str(getattr(product, "name", "") or "")
    sensitive = is_sensitive_product(product)
    try:
        binding = AgentAccessContractBinding.objects.select_related("contract").get(product_id=product.pk)
        contract = binding.contract
        access = agent_access_allowed(product.pk)
        level = agent_query_value(contract.custom_properties) if access else LEVEL_DENIED
        # SPEED-2309: until SPEED-2178 protects against combined answers (differencing), a sensitive
        # product answers the schema only, whatever the contract says. Lifting this cap is part of SPEED-2178.
        owner_level = level
        capped = SENSITIVE_CAP and sensitive and level != LEVEL_DENIED
        if capped:
            level = LEVEL_DENIED
        columns = contract_columns(contract.schema, table, product_sensitive=sensitive)
        owner_min = min_group_size_value(contract.custom_properties)
    except Exception:
        logger.warning("Agent query policy of product %s could not be resolved; denying", product.pk)
        return denied_policy(product.pk, table)
    return ProductPolicy(
        product_id=str(product.pk),
        table=table,
        level=level,
        sensitive=sensitive,
        min_group_size=owner_min,
        columns=columns,
        agent_access=access,
        capped=capped,
        owner_level=owner_level,
    )


@dataclass(frozen=True)
class Suppression:
    kept: list[Sequence]
    dropped: int


def suppress_small_groups(rows: Iterable[Sequence], count_index: int, min_group_size: int) -> Suppression:
    """Drop every row whose group size (``row[count_index]``) is below ``min_group_size``.

    Fails closed: a size that is missing, not a whole number or below the
    minimum drops the row. ``min_group_size`` is never applied below the
    default floor of 10.
    """
    floor = max(int(min_group_size), DEFAULT_MIN_GROUP_SIZE)
    kept: list[Sequence] = []
    dropped = 0
    for row in rows:
        try:
            size = int(row[count_index])
        except (TypeError, ValueError, IndexError):
            size = -1
        if size >= floor:
            kept.append(row)
        else:
            dropped += 1
    return Suppression(kept=kept, dropped=dropped)
