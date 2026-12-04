"""Structured publication rules and the ODRL policy built from them.

Rules are the tenant's internal, structured form of a publication's policy:
each carries a stable ``id``, its ``type``, its ODRL body (an ``action`` and
an optional ``constraint`` list) and the Keycloak user id of the person who
wrote it (ADR 2026-09-24 §5). ``policy_content`` is built from those rules
*without* the id or authorship, because it is returned verbatim to outside
participants by ``GET /api/dataspace/assets/{id}/policy`` — who wrote a rule,
and its internal identity, stay inside the organization (SPEED-1267).
"""

import re
import uuid

from django.conf import settings

PERMISSION = "permission"
PROHIBITION = "prohibition"
OBLIGATION = "obligation"

#: Revision 1 is the legacy, unversioned URN. Revision 2 introduced the
#: agent-access term (SPEED-1362), so every publication serves revision 2 or
#: later; earlier revisions stay stored in ``policy_history``.
LEGACY_POLICY_URN_VERSION = 1
POLICY_URN_CURRENT_VERSION = 2

# The frontend's clause model calls a duty a "duty"; ODRL and the Adapter API
# call it an obligation. Duties are always normalised to "obligation" on the
# wire (SPEED-1267).
DUTY = "duty"

RULE_TYPES = (PERMISSION, PROHIBITION, OBLIGATION)
RULE_TYPE_CHOICES = (*RULE_TYPES, DUTY)

# The closed vocabularies the Adapter API contract §3.3 allows. The publish
# wizard offers the nine actions first plus the three duty actions, and the
# constraint vocabulary from its builder; a free string here let
# ``"action": "teleport"`` reach a signed policy served outside the
# organization (SPEED-1267 review).
ACTIONS = (
    "use",
    "read",
    "distribute",
    "modify",
    "reproduce",
    "aggregate",
    "anonymize",
    "extract",
    "transfer",
    "delete",
    "inform",
    "attribute",
)
# The obligations an organization reviewer may add (ADR 2026-09-24 §5: rules
# that only narrow use). Each one asks the consumer to do something extra:
# erase the data, notify, credit the source or anonymize. An obligation to
# "use" or "distribute" would compel use rather than narrow it, so the other
# actions are refused for reviewer obligations (SPEED-1285 review). The first
# three are the wizard's duty actions.
NARROWING_OBLIGATION_ACTIONS = ("delete", "inform", "attribute", "anonymize")
LEFT_OPERANDS = ("purpose", "spatial", "dateTime", "elapsedTime", "count")
OPERATORS = ("eq", "neq", "lt", "lteq", "gt", "gteq")

#: The additive ODRL term of a publication (SPEED-1362). It is reserved: it is
#: not in LEFT_OPERANDS, so a drafter's structured rule cannot smuggle a second,
#: conflicting value into the signed policy.
AGENT_ACCESS_TERM = "agentAccess"
AGENT_ACCESS_ALLOWED = "allowed"
AGENT_ACCESS_DENIED = "denied"
AGENT_ACCESS_VALUES = (AGENT_ACCESS_ALLOWED, AGENT_ACCESS_DENIED)

_TYPE_ALIASES = {DUTY: OBLIGATION}


def normalize_rule_type(value: str) -> str:
    """Return the canonical ODRL rule type for a client-supplied value."""
    normalized = _TYPE_ALIASES.get(value, value)
    if normalized not in RULE_TYPES:
        raise ValueError(f"Unsupported rule type: {value!r}")
    return normalized


def policy_urn(asset_id, version=None) -> str:
    """The policy URN for one revision of one asset's policy.

    A policy URN is immutable: the document served under a URN never changes.
    Revision 1 is the legacy unversioned form, ``urn:policy:{operator_did}:{asset_id}``,
    which existing publications keep serving with its original bytes. Every
    later revision appends ``:v{version}`` (SPEED-1362), and the asset's
    ``policy_id`` moves to the new URN while the old one stays resolvable.

    The Adapter API contract §3.1 requires ``policy_id`` to be stable for the
    lifetime of an asset version, and §3.3 requires the document's ``uid`` to
    equal it. Deriving both from the operator DID and the asset — never from
    the optional ``policy_template_ref`` — is what makes two publications from
    one template carry distinct policy URNs (SPEED-1267 review).
    """
    if version is None:
        version = POLICY_URN_CURRENT_VERSION
    version = int(version)
    if version < LEGACY_POLICY_URN_VERSION:
        raise ValueError(f"Unsupported policy revision: {version!r}")
    operator_did = getattr(settings, "OPERATOR_DID", "did:web:example.org")
    base = f"urn:policy:{operator_did}:{asset_id}"
    if version == LEGACY_POLICY_URN_VERSION:
        return base
    return f"{base}:v{version}"


def publication_policy_urn(publication) -> str:
    """The current policy URN of a publication, as its asset's ``policy_id``."""
    return policy_urn(
        publication.asset_id,
        getattr(publication, "policy_version", POLICY_URN_CURRENT_VERSION),
    )


_POLICY_URN = re.compile(
    r"^urn:policy:.+:(?P<asset_id>[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-"
    r"[0-9a-fA-F]{4}-[0-9a-fA-F]{12})(?::v(?P<version>[0-9]{1,9}))?$"
)


def parse_policy_urn(value) -> tuple[str, int] | None:
    """``(asset id, revision)`` for a policy URN this operator serves, or None.

    An unversioned URN is revision 1 (the legacy form); ``:v{version}`` names a
    later revision. The operator DID inside the URN is not trusted: the parsed
    asset and revision are rebuilt with ``policy_urn`` and must give back
    exactly ``value``, so a URN under another DID, or spelled in a form the
    Adapter API never serves (``:v1``, ``:v02``, an upper-case UUID), is not a
    policy URN here and resolves nothing (SPEED-1362 review).
    """
    match = _POLICY_URN.fullmatch(str(value))
    if match is None:
        return None
    try:
        asset_id = uuid.UUID(match.group("asset_id"))
    except (TypeError, ValueError):
        return None
    version = int(match.group("version") or LEGACY_POLICY_URN_VERSION)
    if version < LEGACY_POLICY_URN_VERSION:
        return None
    if str(value) != policy_urn(asset_id, version):
        return None
    return str(asset_id), version


def asset_urn(asset_id) -> str:
    """The asset URN the contract's rules carry as their ``target``."""
    return f"urn:uuid:{asset_id}"


def agent_access_rule(asset_id, value):
    """The ODRL rule carrying a publication's agent-access term, or None.

    ``denied`` adds a prohibition to use the asset constrained to
    ``agentAccess eq denied``. ``allowed`` adds no rule: ODRL permissions are
    alternatives, so a standalone permission would let an agent match a grant
    the drafter never wrote, without their constraints (SPEED-1362 review).
    The term can restrict agent access, never widen the drafter's rules. An
    unknown value is treated as ``denied``, the fail-closed default.
    """
    if value == AGENT_ACCESS_ALLOWED:
        return None
    return PROHIBITION, {
        "target": asset_urn(asset_id),
        "action": "use",
        "constraint": [{"leftOperand": AGENT_ACCESS_TERM, "operator": "eq", "rightOperand": AGENT_ACCESS_DENIED}],
    }


def stamp_rules(rules, authored_by, *, existing=()):
    """Return the rules with their id, canonical type, ODRL body and author.

    A rule keeps the client-supplied ``id`` when it has one and gets a
    server-generated one otherwise, so every stored rule has a stable identity
    an edit can hold on to (SPEED-1267 review); the id never reaches the built
    policy.

    A rule whose id matches one of the ``existing`` stored rules keeps that
    rule's ``authored_by``: saving a publication's rules never re-attributes a
    rule someone else wrote (ADR 2026-09-24 §5, SPEED-1285). Every other rule
    is attributed to ``authored_by``, which always comes from the signed-in
    person, never from the request body, so a client cannot attribute a rule
    to someone else.
    """
    authors = {
        str(rule["id"]): rule["authored_by"] for rule in existing or [] if rule.get("id") and rule.get("authored_by")
    }
    stamped = []
    for rule in rules or []:
        rule_id = str(rule.get("id") or uuid.uuid4())
        stamped.append(
            {
                "id": rule_id,
                "type": normalize_rule_type(rule["type"]),
                "action": rule["action"],
                "constraint": list(rule.get("constraint") or []),
                "authored_by": str(authors.get(rule_id, authored_by)),
            }
        )
    return stamped


def build_policy_content(*, asset_id, rules) -> dict:
    """Build the ODRL policy document from structured rules, without authorship.

    Every rule carries the asset's URN as its ``target`` and the document's
    ``uid`` is the asset's ``policy_urn``, both as in the Adapter API contract
    §3.3. A rule with no constraints omits the ``constraint`` key rather than
    sending an empty list.
    """
    policy = {
        "@context": "http://www.w3.org/ns/odrl.jsonld",
        "@type": "Set",
        "uid": policy_urn(asset_id),
        PERMISSION: [],
        PROHIBITION: [],
        OBLIGATION: [],
    }

    for rule in rules or []:
        body = {
            "target": asset_urn(asset_id),
            "action": rule["action"],
        }
        constraint = list(rule.get("constraint") or [])
        if constraint:
            body["constraint"] = constraint
        # The body is built from named keys, so the rule's ``id`` cannot reach
        # the wire; this only has to keep a smuggled ``authored_by`` out.
        policy[normalize_rule_type(rule["type"])].append(_without_authorship(body))

    return policy


def _without_authorship(value):
    """Recursively drop any ``authored_by`` key from a rule body.

    Authorship must never reach the wire, even if a client smuggled the key
    into a free-form value such as a ``rightOperand``. Rules are stored with
    their author, but the policy document served outside the organization
    carries only the ODRL body.
    """
    if isinstance(value, dict):
        return {key: _without_authorship(item) for key, item in value.items() if key != "authored_by"}
    if isinstance(value, list):
        return [_without_authorship(item) for item in value]
    return value
