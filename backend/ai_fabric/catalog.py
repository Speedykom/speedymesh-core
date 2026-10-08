"""The AI features this deployment will tell an administrator about.

AI Fabric is a control plane for every AI feature in SpeedyMesh, and the
administration screens are built around that. Exactly one feature is actually
governed today: :setting:`AI_GOVERNANCE["FEATURE_ID"]`, which the browser-facing
facade injects into every governed read and write. Everything else in the
configured catalog is a roadmap entry.

Keeping the list here rather than in the frontend is what stops the browser
inventing product facts, and forcing the status from the governed feature id --
rather than reading it out of the configuration -- is what stops the
configuration inventing them either. A deployment can rename a feature or add a
planned one; it cannot use this file to claim something is governed when no part
of the stack governs it.
"""

from __future__ import annotations

from django.conf import settings

#: A feature the facade governs today, and one it does not.
AVAILABLE = "available"
PLANNED = "planned"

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
    entries: list[dict] = []
    seen: set[str] = set()

    for item in settings.AI_FABRIC_FEATURE_CATALOG or []:
        entry = _entry(item)
        if entry is None or entry["feature_id"] in seen:
            continue
        seen.add(entry["feature_id"])
        entry["status"] = AVAILABLE if entry["feature_id"] == governed else PLANNED
        entries.append(entry)

    if governed and governed not in seen:
        entries.insert(
            0,
            {
                "feature_id": governed,
                "label": governed,
                "description": "",
                "status": AVAILABLE,
            },
        )

    entries.sort(key=lambda entry: (entry["status"] != AVAILABLE, entry["label"].casefold()))
    return entries
