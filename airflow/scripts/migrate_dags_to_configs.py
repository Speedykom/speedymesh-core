#!/usr/bin/env python3
"""Convert factory-generated DAG files into pipeline config JSON.

Reads each DAG file with ``ast.parse`` and never imports it. Runs on the host:
the DAG folder is mounted read-only into the Airflow containers, so ``--delete``
only works outside them.

    python3 migrate_dags_to_configs.py --dry-run
    python3 migrate_dags_to_configs.py --delete
"""

import argparse
import ast
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "plugins"))

from dag_factory import schema  # noqa: E402
from dag_paths import (  # noqa: E402
    BUILDER_FILENAME,
    DEFAULT_CONFIG_ROOT,
    DEFAULT_DAG_ROOT,
    generated_dag_files,
)


class ExtractionError(Exception):
    """Raised when a DAG file does not match the generated layout."""


def _literal(node):
    try:
        return ast.literal_eval(node)
    except (ValueError, SyntaxError):
        raise ExtractionError(f"non-literal value at line {node.lineno}") from None


def _keywords(call: ast.Call) -> dict:
    return {kw.arg: kw.value for kw in call.keywords if kw.arg}


def _find_call(tree: ast.AST, name: str) -> ast.Call:
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            func = node.func
            if isinstance(func, ast.Name) and func.id == name:
                return node
    raise ExtractionError(f"no {name}(...) call found")


def _datetime_to_iso(node: ast.AST) -> str:
    if not isinstance(node, ast.Call):
        raise ExtractionError("start_date is not a datetime(...) call")
    parts = [_literal(arg) for arg in node.args[:3]]
    if len(parts) != 3:
        raise ExtractionError("start_date needs year, month and day")
    return f"{int(parts[0]):04d}-{int(parts[1]):02d}-{int(parts[2]):02d}"


def _owner(tree: ast.AST) -> str:
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            targets = [t.id for t in node.targets if isinstance(t, ast.Name)]
            if "default_args" in targets and isinstance(node.value, ast.Dict):
                for key, value in zip(node.value.keys, node.value.values):
                    if isinstance(key, ast.Constant) and key.value == "owner":
                        return _literal(value)
    raise ExtractionError("no owner in default_args")


def extract(source: str) -> dict:
    """Return the pipeline config described by a generated DAG file."""
    tree = ast.parse(source)

    dag_call = _find_call(tree, "DAG")
    if not dag_call.args:
        raise ExtractionError("DAG(...) has no positional dag_id")
    dag_kwargs = _keywords(dag_call)

    hop_call = _find_call(tree, "HopPipelineOperator")
    hop_kwargs = _keywords(hop_call)
    if "pipeline" not in hop_kwargs:
        raise ExtractionError("HopPipelineOperator has no pipeline")

    pipeline_ref = _literal(hop_kwargs["pipeline"])
    user_id, _, pipeline_file = pipeline_ref.partition("/")
    if not user_id or not pipeline_file:
        raise ExtractionError(f"unexpected pipeline reference {pipeline_ref!r}")

    schedule = None
    if "schedule_interval" in dag_kwargs:
        schedule = _literal(dag_kwargs["schedule_interval"])
        if isinstance(schedule, str) and schedule.strip().lower() in ("", "none"):
            schedule = None

    display_name = (
        _literal(dag_kwargs["dag_display_name"])
        if "dag_display_name" in dag_kwargs
        else _literal(dag_call.args[0])
    )

    config = {
        "version": schema.CONFIG_VERSION,
        "dag_id": _literal(dag_call.args[0]),
        "display_name": display_name,
        "description": (
            _literal(dag_kwargs["description"]) if "description" in dag_kwargs else ""
        ),
        "owner": _owner(tree),
        "user_id": user_id,
        "pipeline_file": pipeline_file,
        "start_date": _datetime_to_iso(dag_kwargs.get("start_date")),
        "schedule": schedule,
    }

    # The retired template used the display name as the ClickHouse table.
    if isinstance(display_name, str) and schema._TABLE_NAME.match(display_name):
        config["table_name"] = display_name

    return config


def convert(dags_dir: str, config_dir: str, dry_run: bool, delete: bool = False) -> int:
    converted, failed, removed = [], [], []

    for path in generated_dag_files(dags_dir):
        name = os.path.basename(path)
        try:
            with open(path, "r") as handle:
                config = schema.validate(extract(handle.read()))
        except (ExtractionError, schema.ConfigError, OSError, SyntaxError) as exc:
            failed.append((name, str(exc)))
            continue

        if not dry_run:
            try:
                os.makedirs(config_dir, exist_ok=True)
                target = os.path.join(config_dir, f"{config['dag_id']}.json")
                with open(target, "w") as handle:
                    json.dump(config, handle, indent=2, sort_keys=True)
                if delete:
                    os.remove(path)
                    removed.append(name)
            except OSError as exc:
                failed.append((name, str(exc)))
                continue

        converted.append(config)

    for config in converted:
        print(
            f"  OK   {config['dag_id']:<40} "
            f"pipeline={config['pipeline_file']} schedule={config['schedule']} "
            f"table={config['table_name']}"
        )
    for name, reason in failed:
        print(f"  FAIL {name:<40} {reason}")

    print(f"\n{len(converted)} converted, {len(failed)} need manual handling")
    if removed:
        print(f"{len(removed)} generated DAG file(s) deleted")
    if dry_run:
        print("(dry run: nothing was written)")
    return 1 if failed else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dags-dir", default=DEFAULT_DAG_ROOT)
    parser.add_argument("--config-dir", default=DEFAULT_CONFIG_ROOT)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--delete",
        action="store_true",
        help="remove each generated DAG file once its config is written",
    )
    args = parser.parse_args()
    return convert(args.dags_dir, args.config_dir, args.dry_run, args.delete)


if __name__ == "__main__":
    raise SystemExit(main())
