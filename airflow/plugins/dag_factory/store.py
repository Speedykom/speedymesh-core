"""Filesystem store for pipeline configs.

Configs live outside the DAG folder and are never imported: the builder reads
them as data. Standard library only, so it is unit-testable without Airflow.
"""

import json
import os
import tempfile
from typing import Iterator, Optional, Tuple

from dag_paths import DEFAULT_CONFIG_ROOT, UnsafeDagPathError, resolve_config_path

__all__ = [
    "DEFAULT_CONFIG_ROOT",
    "UnsafeDagPathError",
    "path_for",
    "put",
    "get",
    "list_raw",
    "delete",
]


def path_for(dag_id: str, root: Optional[str] = None) -> str:
    """Return the contained path of the config file for ``dag_id``."""
    return resolve_config_path(dag_id, root=root or DEFAULT_CONFIG_ROOT)


def put(config: dict, root: Optional[str] = None) -> str:
    """Write a validated config, replacing any existing one atomically."""
    path = path_for(config["dag_id"], root=root)
    directory = os.path.dirname(path)
    os.makedirs(directory, exist_ok=True)

    fd, tmp_path = tempfile.mkstemp(dir=directory, suffix=".tmp")
    try:
        with os.fdopen(fd, "w") as handle:
            json.dump(config, handle, indent=2, sort_keys=True)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp_path, 0o660)
        os.replace(tmp_path, path)
    except BaseException:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        raise
    return path


def get(dag_id: str, root: Optional[str] = None) -> Optional[dict]:
    """Return the stored document for ``dag_id``, or None if absent."""
    path = path_for(dag_id, root=root)
    try:
        with open(path, "r") as handle:
            return json.load(handle)
    except FileNotFoundError:
        return None


def list_raw(root: Optional[str] = None) -> Iterator[Tuple[str, Optional[dict]]]:
    """Yield ``(dag_id, document)`` for every ``.json`` file in the store.

    Documents are returned unvalidated; callers must run them through
    ``schema.validate``. ``document`` is None when the file could not be read
    or parsed, so the caller can report it rather than lose it silently.
    """
    root = root or DEFAULT_CONFIG_ROOT
    try:
        names = sorted(os.listdir(root))
    except FileNotFoundError:
        return

    for name in names:
        if not name.endswith(".json"):
            continue
        dag_id = name[: -len(".json")]
        try:
            path = path_for(dag_id, root=root)
            with open(path, "r") as handle:
                document = json.load(handle)
        except (UnsafeDagPathError, OSError, ValueError):
            document = None
        yield dag_id, document if isinstance(document, dict) else None


def delete(dag_id: str, root: Optional[str] = None) -> bool:
    """Remove a config. Returns False when it was already absent."""
    path = path_for(dag_id, root=root)
    try:
        os.remove(path)
        return True
    except FileNotFoundError:
        return False
