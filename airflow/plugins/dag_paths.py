"""Path-containment helpers for the Airflow DAG factory endpoint.

Kept import-light on purpose (only the standard library, no airflow/flask), so
the containment logic can be unit-tested in any Python environment without an
Airflow runtime. SPEED-643/642/644: the factory used to build DAG file paths
straight from request input, which allowed traversal reads/writes/deletes
outside the DAG directory. Every file operation now routes through
``resolve_dag_path`` and rejects anything that is not an immediate ``.py``
child of the configured DAG root.
"""

import os

# A DAG id is a single path segment: letters, digits, underscore, hyphen.
# No dots (blocks "..", hidden files and double extensions), no separators,
# no whitespace, no encoded traversal.
_SAFE_SEGMENT = frozenset(
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"
)

DEFAULT_DAG_ROOT = "/opt/airflow/dags"


class UnsafeDagPathError(ValueError):
    """Raised when a requested DAG id/path escapes the DAG root."""


def is_safe_segment(name: str) -> bool:
    """True only for a non-empty single-segment name with no traversal chars."""
    return bool(name) and all(ch in _SAFE_SEGMENT for ch in name)


def resolve_dag_path(dag_id: str, root: str = DEFAULT_DAG_ROOT) -> str:
    """Return the absolute path of ``<root>/<dag_id>.py``, or raise.

    Rejects empty/None ids, ids with separators, dots, encoded separators,
    absolute paths, and any target that does not resolve to a direct ``.py``
    child of ``root`` (covers symlink escapes via realpath).
    """
    if not isinstance(dag_id, str) or not is_safe_segment(dag_id):
        raise UnsafeDagPathError(f"invalid DAG id: {dag_id!r}")

    root_real = os.path.realpath(root)
    candidate = os.path.realpath(os.path.join(root_real, f"{dag_id}.py"))

    # must sit directly inside the DAG root (parent is exactly the root)
    if os.path.dirname(candidate) != root_real:
        raise UnsafeDagPathError(f"DAG path escapes root: {dag_id!r}")
    if not candidate.endswith(".py"):
        raise UnsafeDagPathError(f"DAG path is not a .py file: {dag_id!r}")
    return candidate
