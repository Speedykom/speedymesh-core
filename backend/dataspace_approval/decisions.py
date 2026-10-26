"""Recording a review decision together with a copy of what it decided.

An approval applies to a specific version of the metadata and policy (ADR
2026-09-24 §5). So every decision, at the team stage and at the organization
stage, keeps a snapshot of the publication it decided, and the SHA-256 digest
of that snapshot. A later edit, resubmit or added rule can then never rewrite
what a reviewer saw or approved (SPEED-1285).

Both decide views write their decision rows through ``record_decision``.
"""

import hashlib
import json

from dataspace.served_metadata import product_metadata
from utils.policy_signing import build_odrl_policy

from .models import PublicationApprovalDecision


def publication_snapshot(publication) -> dict:
    """What a decision on ``publication`` decides, as it stands right now.

    The revision, description, visibility, the structured rules with their ids
    and authors, the ODRL policy built from them as the Adapter API serves it
    (``build_odrl_policy``: the policy URN as ``uid``, no authorship), and the
    data product's served metadata, output-port contracts included
    (``product_metadata``). An organization approval makes that last part the
    publication's ``approved_metadata``.
    """
    return {
        "revision": publication.revision,
        "description": publication.description,
        "visibility": publication.visibility,
        "rules": json.loads(json.dumps(publication.rules or [])),
        "policy": json.loads(json.dumps(build_odrl_policy(publication), default=str)),
        "data_product": json.loads(json.dumps(product_metadata(publication.data_product), default=str)),
    }


def snapshot_digest(snapshot: dict) -> str:
    """SHA-256 (hex) of the snapshot's canonical JSON: sorted keys, compact."""
    canonical = json.dumps(snapshot, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def record_decision(
    publication,
    *,
    stage,
    decision,
    decided_by,
    tenant,
    reason="",
    comment="",
    added_rule_ids=(),
):
    """Create the immutable decision row for ``publication``, with its snapshot.

    ``publication`` must already hold what was decided: for an organization
    approval with narrowing rules, the rules after they were added and the
    policy rebuilt from them. Must be called inside the transaction that moves
    the publication's status, so the row and the move commit together.
    """
    snapshot = publication_snapshot(publication)
    return PublicationApprovalDecision.objects.create(
        publication=publication,
        action_type=PublicationApprovalDecision.ActionType.DATASPACE_PUBLICATION_APPROVAL,
        stage=stage,
        decision=decision,
        reason=reason,
        comment=comment,
        # An approval applies to a specific version (ADR §5).
        publication_revision=publication.revision,
        publication_snapshot=snapshot,
        publication_snapshot_digest=snapshot_digest(snapshot),
        added_rule_ids=list(added_rule_ids),
        publication_asset_id_snapshot=publication.asset_id,
        publication_dataspace_id_snapshot=publication.dataspace_id,
        decided_by_keycloak_user_id=str(decided_by),
        sovereign_tenant_id_snapshot=tenant.id,
        sovereign_tenant_org_name_snapshot=tenant.org_name,
    )
