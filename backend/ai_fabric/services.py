"""Trusted SpeedyMesh-side orchestration for governed DataLens access."""

from django.conf import settings

from .client import AIGovernanceClient, AIGovernanceError
from .membership import resolve_session_membership
from .models import DataLensWorkspace

#: The launch contexts a governed DataLens launch can carry. Which one is used
#: is the deployment's setting (AI_GOVERNANCE["CONTEXT_SCHEMA"]), never the browser's.
DATALENS_PRODUCT_SCHEMA = "datalens/1"
DATALENS_WORKSPACE_SCHEMA = "datalens/2"

_SAFE_DENIAL_LEVELS = {"feature", "organization", "team", "user"}
_SAFE_DENIAL_CODES = {
    "",
    "FEATURE_DISABLED",
    "FEATURE_NOT_ENTITLED",
    "BUDGET_UNAVAILABLE",
    "BUDGET_SCOPE_MISMATCH",
    "AI_BUDGET_EXCEEDED",
}
# Features whose platform, organization, team and user switches deny whatever
# Governance's global entitlement-enforcement rollout flag says. Governance
# ships that flag off and, while it is off, answers `allowed: true` for every
# configured request -- including one with no entitlement row at all, or with
# the feature switched off for the platform -- and reports the real decision
# only in `eligible`/`denial_code`. A feature listed here reads the real
# decision: a missing or disabled switch denies (fail closed). It is a code
# constant on purpose, so no environment value can drop a feature from it.
# DataLens is not listed: its governed launch keeps the rollout semantics.
ENTITLEMENT_ENFORCED_FEATURES = frozenset({"pipeline_copilot"})
_METER_FIELDS = (
    "limit_tokens",
    "used_tokens",
    "reserved_tokens",
    "remaining_tokens",
    "utilization_percent",
    "resets_at",
)


def governed_datalens_enabled() -> bool:
    """Whether the governed DataLens path (features.ai_fabric_datalens) is on.

    Fails closed: anything other than a literal True, including a missing
    setting, is off. This is separate from deployment_is_enabled(): admins must
    be able to set entitlements and budgets before the rollout.
    """
    return getattr(settings, "AI_FABRIC_DATALENS_ENABLED", False) is True


def feature_configuration(feature_id: str) -> dict:
    """Return one trusted AI Fabric feature configuration or fail closed."""
    features = getattr(settings, "AI_FABRIC_FEATURES", {})
    configuration = features.get(feature_id) if isinstance(features, dict) else None
    # Preserve the established DataLens configuration contract while Core is
    # migrated to feature entries. Existing deployments may set
    # only AI_GOVERNANCE, so letting a module-import-time default override it
    # would silently move DataLens to the wrong deployment.
    # NOTE: the datalens `enabled` below overrides AI_FABRIC_FEATURES (it follows
    # DEPLOYMENT_ENABLED); the governed launch is switched by
    # AI_FABRIC_DATALENS_ENABLED, see governed_datalens_enabled().
    if feature_id == settings.AI_GOVERNANCE["FEATURE_ID"]:
        configuration = {
            **(configuration if isinstance(configuration, dict) else {}),
            "enabled": settings.AI_GOVERNANCE.get("DEPLOYMENT_ENABLED", True),
            "context_schema": settings.AI_GOVERNANCE["CONTEXT_SCHEMA"],
            "deployment_id": settings.AI_GOVERNANCE["DEPLOYMENT_ID"],
        }
    if not isinstance(configuration, dict) or not configuration.get("context_schema"):
        raise AIGovernanceError(
            code="AI_FEATURE_NOT_CONFIGURED",
            message="This AI feature is not configured for the deployment.",
            status_code=503,
            retryable=False,
        )
    return configuration


def deployment_is_enabled() -> bool:
    configuration = settings.AI_GOVERNANCE
    return bool(configuration["ENABLED"] and configuration.get("DEPLOYMENT_ENABLED", False))


def feature_is_enabled(feature_id: str) -> bool:
    configuration = settings.AI_GOVERNANCE
    feature = feature_configuration(feature_id)
    return bool(configuration["ENABLED"] and feature.get("enabled", False))


def _invalid_access_response() -> None:
    raise AIGovernanceError(
        code="AI_GOVERNANCE_INVALID_RESPONSE",
        message="AI Governance returned an invalid access decision.",
        status_code=503,
        retryable=True,
    )


def _safe_access_result(result: dict) -> dict:
    required_booleans = ("enforcement_enabled", "eligible", "allowed")
    if not isinstance(result, dict) or any(not isinstance(result.get(field), bool) for field in required_booleans):
        _invalid_access_response()
    denied_at = result.get("denied_at") or ""
    if not isinstance(denied_at, str):
        _invalid_access_response()
    safe_denied_at = denied_at if denied_at in _SAFE_DENIAL_LEVELS else ("unknown" if denied_at else "")
    denial_code = result.get("denial_code") or ""
    if not isinstance(denial_code, str):
        _invalid_access_response()
    safe_denial_code = denial_code if denial_code in _SAFE_DENIAL_CODES else "AI_ACCESS_DENIED"
    meter = result.get("meter")
    if meter is not None:
        if not isinstance(meter, dict) or any(field not in meter for field in _METER_FIELDS):
            _invalid_access_response()
        token_fields = ("limit_tokens", "used_tokens", "reserved_tokens", "remaining_tokens")
        if any(
            isinstance(meter[field], bool) or not isinstance(meter[field], int) or meter[field] < 0
            for field in token_fields
        ):
            _invalid_access_response()
        utilization = meter["utilization_percent"]
        if isinstance(utilization, bool) or not isinstance(utilization, (int, float)) or utilization < 0:
            _invalid_access_response()
        if not isinstance(meter["resets_at"], str):
            _invalid_access_response()
        meter = {field: meter[field] for field in _METER_FIELDS}
    return {
        "enforcement_active": result["enforcement_enabled"],
        "eligible": result["eligible"],
        "launch_allowed": result["allowed"],
        "denied_at": safe_denied_at,
        "denial_code": safe_denial_code,
        "allowance": meter,
    }


def _enforce_entitlements(access: dict) -> dict:
    """Deny an ineligible caller even when Governance's rollout flag allows it.

    For an entitlement-enforced feature Core is the enforcing party, so the
    decision it reports says enforcement is active: telling an administrator
    "nothing is refused yet" would be false for this feature.
    """
    enforced = {**access, "enforcement_active": True}
    if access["eligible"] and access["launch_allowed"]:
        return enforced
    return {
        **enforced,
        "launch_allowed": False,
        "denied_at": access["denied_at"] or "unknown",
        "denial_code": access["denial_code"] or "AI_ACCESS_DENIED",
    }


def feature_access_decision(feature_id: str, result: dict) -> dict:
    """Governance's access answer, validated, as this feature must apply it."""
    access = _safe_access_result(result)
    if feature_id in ENTITLEMENT_ENFORCED_FEATURES:
        return _enforce_entitlements(access)
    return access


def require_feature_launch_access(feature_id: str, result: dict) -> dict:
    """Raise unless ``feature_id`` may launch; return the applied decision."""
    access = feature_access_decision(feature_id, result)
    _raise_unless_launch_allowed(access)
    return access


def evaluate_feature_access(
    *, feature_id: str, current_user: dict, request_id: str, timeout: float | None = None
) -> dict:
    subject = str((current_user or {}).get("id") or "").strip()
    if not subject:
        raise AIGovernanceError(
            code="AI_UNAUTHENTICATED",
            message="The current user could not be identified.",
            status_code=401,
            retryable=False,
        )
    if not feature_is_enabled(feature_id):
        return {
            "deployment_enabled": False,
            "enforcement_active": False,
            "eligible": False,
            "launch_allowed": False,
            "denied_at": "deployment",
            "denial_code": "AI_GOVERNANCE_DISABLED",
            "allowance": None,
        }
    membership = resolve_session_membership(subject)
    result = AIGovernanceClient(timeout=timeout).evaluate_access(
        subject=subject,
        feature_id=feature_id,
        deployment_id=feature_configuration(feature_id).get("deployment_id", settings.AI_GOVERNANCE["DEPLOYMENT_ID"]),
        organization_id=membership["organization_id"],
        team_id=membership["team_id"],
        request_id=request_id,
    )
    return {"deployment_enabled": True, **feature_access_decision(feature_id, result)}


_UNRESOLVED_MEMBERSHIP_CODES = {
    "AI_MEMBERSHIP_REQUIRED",
    "AI_MEMBERSHIP_AMBIGUOUS",
    "AI_MEMBERSHIP_UNRESOLVED",
}


def evaluate_current_user_access(*, current_user: dict, request_id: str) -> dict:
    """The caller's own governed AI status -- a read, not a billing decision.

    resolve_session_membership() fails closed on purpose: a governed session
    must never bill the wrong team, or nobody. But refusing outright is the
    wrong shape for a status read -- a super_admin or organization_admin has
    no team by design, not by mistake, and that is itself the honest answer,
    not an error to surface as one. AI_MEMBERSHIP_UNAVAILABLE stays an error:
    Keycloak being unreachable is not a fact about this person.
    """
    feature_id = settings.AI_GOVERNANCE["FEATURE_ID"]
    subject = str((current_user or {}).get("id") or "").strip()
    if not subject:
        raise AIGovernanceError(
            code="AI_UNAUTHENTICATED",
            message="The current user could not be identified.",
            status_code=401,
            retryable=False,
        )
    if not feature_is_enabled(feature_id):
        return {
            "deployment_enabled": False,
            "enforcement_active": None,
            "eligible": False,
            "launch_allowed": False,
            "denied_at": "deployment",
            "denial_code": "AI_GOVERNANCE_DISABLED",
            "allowance": None,
        }
    try:
        membership = resolve_session_membership(subject)
    except AIGovernanceError as error:
        if error.code not in _UNRESOLVED_MEMBERSHIP_CODES:
            raise
        return {
            "deployment_enabled": True,
            "enforcement_active": None,
            "eligible": False,
            "launch_allowed": False,
            "denied_at": "user",
            "denial_code": error.code,
            "allowance": None,
        }
    result = AIGovernanceClient().evaluate_access(
        subject=subject,
        feature_id=feature_id,
        deployment_id=feature_configuration(feature_id).get("deployment_id", settings.AI_GOVERNANCE["DEPLOYMENT_ID"]),
        organization_id=membership["organization_id"],
        team_id=membership["team_id"],
        request_id=request_id,
    )
    return {"deployment_enabled": True, **_safe_access_result(result)}


def _require_launch_access(result: dict) -> None:
    _raise_unless_launch_allowed(_safe_access_result(result))


def _raise_unless_launch_allowed(access: dict) -> None:
    if access["launch_allowed"]:
        return
    code = access["denial_code"] or "AI_ACCESS_DENIED"
    status_code = {
        "AI_BUDGET_EXCEEDED": 402,
        "BUDGET_SCOPE_MISMATCH": 409,
        "BUDGET_UNAVAILABLE": 503,
    }.get(code, 403)
    raise AIGovernanceError(
        code=code,
        message=f"AI access is unavailable at the {access['denied_at'] or 'unknown'} level.",
        status_code=status_code,
        retryable=code == "BUDGET_UNAVAILABLE",
    )


def _unconfigured(code: str, message: str) -> AIGovernanceError:
    return AIGovernanceError(code=code, message=message, status_code=503, retryable=False)


def identity_issuer() -> str:
    """The issuer of the identities Core authenticates: its Keycloak realm.

    One realm per deployment, so the issuer Core verifies service tokens
    against is the issuer of the people it authenticates too. Empty means the
    deployment is not configured for governed DataLens, which is an error and
    never a workspace owned by "no issuer".
    """
    issuer = str(settings.AI_FABRIC_SERVICE_AUTH.get("ISSUER") or "").strip()
    if not issuer:
        raise _unconfigured(
            "AI_IDENTITY_ISSUER_UNCONFIGURED",
            "The identity issuer is not configured, so a DataLens workspace cannot be owned.",
        )
    return issuer


def _owned_workspace(*, deployment_id: str, subject: str) -> DataLensWorkspace:
    """The caller's workspace, created on first use. Ownership is the identity
    Core authenticated, never a key the browser supplies."""
    workspace, _ = DataLensWorkspace.objects.get_or_create(
        deployment_id=deployment_id,
        identity_issuer=identity_issuer(),
        subject=subject,
    )
    return workspace


def create_datalens_ai_session(*, data_product, current_user: dict, request_id: str) -> dict:
    if not deployment_is_enabled():
        raise AIGovernanceError(
            code="AI_GOVERNANCE_DISABLED",
            message="AI Governance is disabled for this deployment.",
            status_code=503,
            retryable=False,
        )
    schema = settings.AI_GOVERNANCE["CONTEXT_SCHEMA"]
    if schema not in (DATALENS_PRODUCT_SCHEMA, DATALENS_WORKSPACE_SCHEMA):
        raise _unconfigured(
            "AI_CONTEXT_SCHEMA_UNSUPPORTED",
            "The DataLens launch context schema configured for this deployment is not supported.",
        )
    if schema == DATALENS_WORKSPACE_SCHEMA:
        # Fail on the missing issuer before Governance is asked for anything.
        identity_issuer()
    deployment_id = settings.AI_GOVERNANCE["DEPLOYMENT_ID"]
    # The querying user's own organization and team, not the data product's.
    # Governance bills the team level against whatever this session carries, so
    # sending the product's owner made a cross-team query spend the owning team's
    # allowance -- and left a Team Admin's allocation bounding strangers rather
    # than their own users, which inverts the role model the allocation exists to
    # express. Which data product was queried stays recorded: in `resource` for
    # datalens/1, and as the navigation hint of the launch for datalens/2.
    subject = str(current_user["id"])
    membership = resolve_session_membership(subject)
    client = AIGovernanceClient()
    access = client.evaluate_access(
        subject=subject,
        feature_id=settings.AI_GOVERNANCE["FEATURE_ID"],
        deployment_id=deployment_id,
        organization_id=membership["organization_id"],
        team_id=membership["team_id"],
        request_id=request_id,
    )
    _require_launch_access(access)
    workspace = None
    if schema == DATALENS_WORKSPACE_SCHEMA:
        workspace = _owned_workspace(deployment_id=deployment_id, subject=subject)
        context = {"schema": schema, "resource": {"type": "datalens-workspace", "id": str(workspace.id)}}
    else:
        context = {"schema": schema, "resource": {"type": "data-product", "id": str(data_product.id)}}
    session = client.create_session(
        subject=subject,
        feature_id=settings.AI_GOVERNANCE["FEATURE_ID"],
        deployment_id=deployment_id,
        organization_id=membership["organization_id"],
        team_id=membership["team_id"],
        context=context,
        request_id=request_id,
    )
    if workspace is None:
        return session
    return {**session, "workspace_id": str(workspace.id), "initial_data_product_id": str(data_product.id)}


# ---------------------------------------------------------------------------
# Access-only features: call admission (SPEED-1355)
# ---------------------------------------------------------------------------

_CALL_DENIAL_CODES = {
    "FEATURE_DISABLED",
    "FEATURE_NOT_ENTITLED",
    "CALL_RATE_LIMITED",
    "DAILY_CALL_CAP_REACHED",
    "CALL_CONCURRENCY_LIMITED",
}
_CALL_DENIAL_LEVELS = _SAFE_DENIAL_LEVELS | {"deployment"}


def _invalid_admission_response() -> None:
    raise AIGovernanceError(
        code="AI_GOVERNANCE_INVALID_RESPONSE",
        message="AI Governance returned an invalid call admission.",
        status_code=503,
        retryable=True,
    )


def _safe_admission(result: dict) -> dict:
    """Keep only what Core acts on, and refuse anything that does not add up.

    An admission must carry its lease; a refusal a known code and level. An
    unknown code still refuses, as AI_ACCESS_DENIED.
    """
    if not isinstance(result, dict) or not isinstance(result.get("admitted"), bool):
        _invalid_admission_response()
    if result["admitted"]:
        lease_id = result.get("lease_id")
        if not isinstance(lease_id, str) or len(lease_id) != 32 or not lease_id.isalnum():
            _invalid_admission_response()
        return {"admitted": True, "lease_id": lease_id, "denial_code": "", "denied_at": "", "retry_after": None}
    code = result.get("denial_code") or ""
    denied_at = result.get("denied_at") or ""
    retry_after = result.get("retry_after_seconds")
    if not isinstance(code, str) or not isinstance(denied_at, str):
        _invalid_admission_response()
    if retry_after is not None and (
        isinstance(retry_after, bool) or not isinstance(retry_after, int) or retry_after < 0
    ):
        _invalid_admission_response()
    return {
        "admitted": False,
        "lease_id": None,
        "denial_code": code if code in _CALL_DENIAL_CODES else "AI_ACCESS_DENIED",
        "denied_at": denied_at if denied_at in _CALL_DENIAL_LEVELS else "unknown",
        "retry_after": retry_after,
    }


def admit_feature_call(
    *,
    feature_id: str,
    current_user: dict,
    tool: str,
    product_id: str,
    request_id: str,
    timeout: float | None = None,
) -> dict:
    """Admit one call of an access-only feature for the current user, or refuse it.

    The same scope derivation as :func:`evaluate_feature_access`: Core resolves
    the person's organization and team and states the deployment; Governance
    checks the entitlement chain and the person's request limits in one step
    and holds a lease until :func:`release_feature_call`. With the feature
    switched off in this deployment nothing is asked (gate 1).
    """
    subject = str((current_user or {}).get("id") or "").strip()
    if not subject:
        raise AIGovernanceError(
            code="AI_UNAUTHENTICATED",
            message="The current user could not be identified.",
            status_code=401,
            retryable=False,
        )
    if not feature_is_enabled(feature_id):
        return {
            "admitted": False,
            "lease_id": None,
            "denial_code": "AI_GOVERNANCE_DISABLED",
            "denied_at": "deployment",
            "retry_after": None,
        }
    membership = resolve_session_membership(subject)
    result = AIGovernanceClient(timeout=timeout).admit_call(
        subject=subject,
        feature_id=feature_id,
        deployment_id=feature_configuration(feature_id).get("deployment_id", settings.AI_GOVERNANCE["DEPLOYMENT_ID"]),
        organization_id=membership["organization_id"],
        team_id=membership["team_id"],
        tool=tool,
        product_id=product_id,
        request_id=request_id,
    )
    return _safe_admission(result)


def release_feature_call(
    *, lease_id: str, outcome: str, latency_ms: int, request_id: str, timeout: float | None = None
) -> None:
    """Report how an admitted call ended, which frees its lease (SPEED-1355)."""
    AIGovernanceClient(timeout=timeout).release_call(
        lease_id=lease_id, outcome=outcome, latency_ms=latency_ms, request_id=request_id
    )
