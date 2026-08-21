"""Path-containment helpers for the Airflow DAG factory endpoint.

Standard library only, no airflow/flask, so the containment logic can be
unit-tested in any Python environment without an Airflow runtime. Every file
operation routes through ``resolve_dag_path``/``resolve_config_path``, which
accept only an immediate child of the configured root with the expected
extension.
"""

import os
from typing import List, Optional

# Dots are excluded so "..", hidden files and double extensions cannot appear.
_SAFE_SEGMENT = frozenset(
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"
)

DEFAULT_DAG_ROOT = "/opt/airflow/dags"
DEFAULT_CONFIG_ROOT = "/opt/airflow/dag_configs"

# The only DAG file that is allowed to be generated and remain in the DAG folder is the
# builder itself, which is imported by Airflow to define the DAGs.
BUILDER_FILENAME = "speedymesh_pipelines.py"


class UnsafeDagPathError(ValueError):
    """Raised when a requested DAG id/path escapes the DAG root."""


def is_safe_segment(name: str) -> bool:
    """True only for a non-empty single-segment name with no traversal chars."""
    return bool(name) and all(ch in _SAFE_SEGMENT for ch in name)


def resolve_dag_path(
    dag_id: str, root: str = DEFAULT_DAG_ROOT, suffix: str = ".py"
) -> str:
    """Return the absolute path of ``<root>/<dag_id><suffix>``, or raise.

    Rejects empty/None ids, ids with separators, dots, encoded separators,
    absolute paths, and any target that does not resolve to a direct child of
    ``root`` with ``suffix`` (covers symlink escapes via realpath).
    """
    if not isinstance(dag_id, str) or not is_safe_segment(dag_id):
        raise UnsafeDagPathError(f"invalid DAG id: {dag_id!r}")

    root_real = os.path.realpath(root)
    candidate = os.path.realpath(os.path.join(root_real, f"{dag_id}{suffix}"))

    # parent must be exactly the root
    if os.path.dirname(candidate) != root_real:
        raise UnsafeDagPathError(f"DAG path escapes root: {dag_id!r}")
    if not candidate.endswith(suffix):
        raise UnsafeDagPathError(f"DAG path is not a {suffix} file: {dag_id!r}")
    return candidate


def resolve_config_path(dag_id: str, root: str = DEFAULT_CONFIG_ROOT) -> str:
    """Return the absolute path of ``<root>/<dag_id>.json``, or raise."""
    return resolve_dag_path(dag_id, root=root, suffix=".json")


def shadowing_dag_file(dag_id: str, root: str = DEFAULT_DAG_ROOT) -> Optional[str]:
    """Return the DAG file that would take precedence over ``dag_id``, or None.

    Airflow keys DAGs by id: when a generated ``<dag_id>.py`` is still in the
    folder it wins and the config for the same id is ignored.
    """
    path = resolve_dag_path(dag_id, root=root)
    return path if os.path.isfile(path) else None


def generated_dag_files(root: str = DEFAULT_DAG_ROOT) -> List[str]:
    """Return every leftover generated DAG file in ``root``, sorted by name."""
    try:
        names = sorted(os.listdir(root))
    except OSError:
        return []
    return [
        os.path.join(root, name)
        for name in names
        if name.endswith(".py") and name != BUILDER_FILENAME
    ]
