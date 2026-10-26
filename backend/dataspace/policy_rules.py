"""Structured publication rules and the ODRL policy built from them.

Rules are the tenant's internal, structured form of a publication's policy:
each carries a stable ``id``, its ``type``, its ODRL body (an ``action`` and
an optional ``constraint`` list) and the Keycloak user id of the person who
wrote it (ADR 2026-09-24 §5). ``policy_content`` is built from those rules
*without* the id or authorship, because it is returned verbatim to outside
participants by ``GET /api/dataspace/assets/{id}/policy`` — who wrote a rule,
and its internal identity, stay inside the organization (SPEED-1267).
"""

import uuid

from django.conf import settings

PERMISSION = "permission"
PROHIBITION = "prohibition"
OBLIGATION = "obligation"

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

_TYPE_ALIASES = {DUTY: OBLIGATION}


def normalize_rule_type(value: str) -> str:
    """Return the canonical ODRL rule type for a client-supplied value."""
    normalized = _TYPE_ALIASES.get(value, value)
    if normalized not in RULE_TYPES:
        raise ValueError(f"Unsupported rule type: {value!r}")
    return normalized


def policy_urn(asset_id) -> str:
    """The policy URN bound to one asset.

    The Adapter API contract §3.1 requires ``policy_id`` to be stable for the
    lifetime of an asset version, and §3.3 requires the document's ``uid`` to
    equal it. Deriving both from the operator DID and the asset — never from
    the optional ``policy_template_ref`` — is what makes two publications from
    one template carry distinct policy URNs (SPEED-1267 review).
    """
    operator_did = getattr(settings, "OPERATOR_DID", "did:web:example.org")
    return f"urn:policy:{operator_did}:{asset_id}"


def asset_urn(asset_id) -> str:
    """The asset URN the contract's rules carry as their ``target``."""
    return f"urn:uuid:{asset_id}"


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
