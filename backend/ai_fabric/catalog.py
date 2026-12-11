"""The AI features this deployment will tell an administrator about.

AI Fabric is a control plane for every AI feature in SpeedyMesh, and the
feature list follows from that. The features governed are:

- the metered feature :setting:`AI_GOVERNANCE["FEATURE_ID"]`, with budgets,
  sessions and model policy;
- Pipeline Copilot, metered too, when its Core path governs it (through
  :mod:`ai_fabric.copilot`);
- every access-only feature (``governance_mode: access_only`` in
  :setting:`AI_FABRIC_FEATURES`, MCP) that this deployment has switched on,
  with entitlements, request limits and call metadata only (SPEED-1355).

A caller selects one of them and the facade injects its id into every
governed read and write. Everything else in the configured catalog is a
roadmap entry.

Keeping the list here rather than in the frontend is what stops the browser
inventing product facts, and forcing the status from the governed feature id --
rather than reading it out of the configuration -- is what stops the
configuration inventing them either. A deployment can rename a feature or add a
planned one; it cannot use this file to claim something is governed when no part
of the stack governs it.
"""

from __future__ import annotations

from django.conf import settings

from .copilot import FEATURE_ID as COPILOT_FEATURE_ID
from .copilot import copilot_is_governed

#: A feature the facade governs today, and one it does not.
AVAILABLE = "available"
PLANNED = "planned"
#: How Governance governs a feature (the same values as its ``governance_mode``).
METERED = "metered"
ACCESS_ONLY = "access_only"


def governance_mode(feature_id: str) -> str:
    """``access_only`` only when Core's own feature configuration says so; else metered."""
    features = getattr(settings, "AI_FABRIC_FEATURES", {})
    configuration = features.get(feature_id) if isinstance(features, dict) else None
    mode = configuration.get("governance_mode") if isinstance(configuration, dict) else None
    return ACCESS_ONLY if mode == ACCESS_ONLY else METERED


def governed_features() -> list[str]:
    """The features the facade manages here: the metered one, Pipeline Copilot when governed, then the access-only ones switched on."""
    governed = str(settings.AI_GOVERNANCE["FEATURE_ID"] or "").strip()
    features = getattr(settings, "AI_FABRIC_FEATURES", {})
    access_only = sorted(
        feature_id
        for feature_id, configuration in (features.items() if isinstance(features, dict) else ())
        if feature_id != governed
        and isinstance(configuration, dict)
        and configuration.get("enabled") is True
        and governance_mode(feature_id) == ACCESS_ONLY
    )
    metered = [governed] if governed else []
    if copilot_is_governed() and COPILOT_FEATURE_ID not in metered:
        metered.append(COPILOT_FEATURE_ID)
    return metered + access_only


_FIELDS = ("feature_id", "label", "description")


def _entry(item: object) -> dict | None:
    """Return one sanitized catalog entry, or ``None`` for a malformed one.

    Malformed entries are dropped rather than raised: a typo in an operator's
    catalog override should cost that one row, not the whole administration
    section.
    """
    if not isinstance(item, dict):
        return None
    feature_id = str(item.get("feature_id") or "").strip()
    label = str(item.get("label") or "").strip()
    if not feature_id or not label:
        return None
    return {
        "feature_id": feature_id,
        "label": label,
        "description": str(item.get("description") or "").strip(),
    }


def feature_catalog() -> list[dict]:
    """The catalog, with availability derived rather than configured.

    The governed feature is always present and always first, even if an operator
    left it out of the catalog, because a screen that lists AI features without
    the one being metered would be actively misleading.
    """
    governed = str(settings.AI_GOVERNANCE["FEATURE_ID"] or "").strip()
    managed = set(governed_features())
    entries: list[dict] = []
    seen: set[str] = set()

    for item in settings.AI_FABRIC_FEATURE_CATALOG or []:
        entry = _entry(item)
        if entry is None or entry["feature_id"] in seen:
            continue
        seen.add(entry["feature_id"])
        entry["status"] = AVAILABLE if entry["feature_id"] in managed else PLANNED
        entry["governance_mode"] = governance_mode(entry["feature_id"])
        entries.append(entry)

    if governed and governed not in seen:
        entries.insert(
            0,
            {
                "feature_id": governed,
                "label": governed,
                "description": "",
                "status": AVAILABLE,
                "governance_mode": METERED,
            },
        )

    entries.sort(key=lambda entry: (entry["status"] != AVAILABLE, entry["label"].casefold()))
    return entries
