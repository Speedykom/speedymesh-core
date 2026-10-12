#!/bin/bash
#
# Runs every recipe in ./datasources and records the outcome of each one in a
# JSON status file, which the container healthcheck reads. Every recipe runs
# even when an earlier one fails; the exit code is non-zero if any failed.
# The Superset recipe is optional and may be skipped (see skip_reason).

FOLDER="./datasources"
STATUS_FILE="${DATAHUB_INGESTION_STATUS_FILE:-/tmp/datahub-ingestion-status.json}"

# for debugging please keep it there
datahub version

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# superset_ingestion.yaml is optional: Superset can be off in this stack
# (SUPERSETS_ENABLED, the backend's flag, handed in by compose) and its
# dedicated login may not exist yet. Prints why the recipe is skipped, or
# nothing when it is to run. It never runs with a blank username or password:
# the source would log in with nulls and fail every hour.
skip_reason() {
    if [[ "$(basename "$1")" != "superset_ingestion.yaml" ]]; then
        return
    fi
    case "$(printf '%s' "${SUPERSETS_ENABLED:-}" | tr '[:upper:]' '[:lower:]')" in
        1|true) ;;
        *) echo "Superset is off (SUPERSETS_ENABLED=${SUPERSETS_ENABLED:-unset})"; return ;;
    esac
    local username="${DATAHUB_SUPERSET_INGEST_USERNAME:-}" password="${DATAHUB_SUPERSET_INGEST_PASSWORD:-}"
    # whitespace-only counts as empty: spaces are not a login
    if [[ -z "${username//[[:space:]]/}" || -z "${password//[[:space:]]/}" ]]; then
        echo "DATAHUB_SUPERSET_INGEST_USERNAME or DATAHUB_SUPERSET_INGEST_PASSWORD is empty"
    fi
}

# The Superset recipe needs the name Superset gives its ClickHouse connection
# (SUPERSET_SPEEDYMESH_DB_NAME, a deployment value handed in by compose) as a
# database_alias key, and the recipe loader expands ${VAR} in values only. So
# the alias is added here, at run time, into a temporary copy of the recipe by
# a YAML-aware step: the name is data and is never evaluated. The committed
# recipe carries no connection name.
render_superset_recipe() {   # source recipe, target path
    python3 - "$1" "$2" <<'PY'
import os
import sys

import yaml

source, target = sys.argv[1:3]
# the configured default and quote handling
name = os.environ.get("SUPERSET_SPEEDYMESH_DB_NAME", "").strip('"') or "SpeedyMesh ClickHouse"
with open(source, encoding="utf-8") as fh:
    recipe = yaml.safe_load(fh)
recipe["source"]["config"]["database_alias"] = {name: ""}
with open(target, "w", encoding="utf-8") as fh:
    yaml.safe_dump(recipe, fh, sort_keys=False)
PY
}

# one line per recipe: name, exit code, seconds, started, finished, skipped (1 or 0)
RESULTS="$(mktemp)"
RENDERED="$(mktemp)"
trap 'rm -f "${RESULTS}" "${RENDERED}"' EXIT
STARTED="$(now)"
FAILED=0

shopt -s nullglob
for file in "$FOLDER"/*.yaml "$FOLDER"/*.yml; do
    if [[ -f "$file" ]]; then
        reason="$(skip_reason "$file")"
        if [[ -n "$reason" ]]; then
            echo "skipping $file: ${reason}"
            printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(basename "$file")" 0 0 "$(now)" "$(now)" 1 >> "${RESULTS}"
            continue
        fi
        echo "ingesting this $file... please wait"
        recipe_started="$(now)"
        t0=$SECONDS
        recipe="$file"
        rc=0
        if [[ "$(basename "$file")" == "superset_ingestion.yaml" ]]; then
            if render_superset_recipe "$file" "$RENDERED"; then
                recipe="$RENDERED"
            else
                echo "error rendering $file, not run"
                rc=1
            fi
        fi
        if [[ $rc -eq 0 ]]; then
            datahub ingest -c "$recipe"
            rc=$?
        fi
        if [[ $rc -ne 0 ]]; then
            echo "error encountered in $file (exit ${rc}), continuing... please wait"
            FAILED=1
        fi
        printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(basename "$file")" "$rc" "$((SECONDS - t0))" "$recipe_started" "$(now)" 0 >> "${RESULTS}"
    fi
done

if [[ ! -s "${RESULTS}" ]]; then
    echo "no recipes found in ${FOLDER}"
    FAILED=1
fi

# Written to a temp file and renamed, so the healthcheck never reads a
# half-written status. Names and numbers only: no recipe contents, no secrets.
python3 - "${STATUS_FILE}" "${STARTED}" "$(now)" "${RESULTS}" <<'PY'
import json
import os
import sys

status_file, started, finished, results = sys.argv[1:5]
recipes = []
with open(results, encoding="utf-8") as fh:
    for line in fh:
        name, exit_code, seconds, recipe_started, recipe_finished, skipped = line.rstrip("\n").split("\t")
        recipes.append(
            {
                "name": name,
                "ok": exit_code == "0",
                "exit_code": int(exit_code),
                "seconds": int(seconds),
                "started": recipe_started,
                "finished": recipe_finished,
                "skipped": skipped == "1",
            }
        )
# an empty recipe folder is a broken image, not a successful run; a skipped
# recipe is recorded with exit code 0 and is not a failure
ok = bool(recipes) and all(recipe["ok"] for recipe in recipes)
status = {"started": started, "finished": finished, "ok": ok, "recipes": recipes}
tmp = status_file + ".tmp"
with open(tmp, "w", encoding="utf-8") as fh:
    json.dump(status, fh, indent=2)
    fh.write("\n")
os.replace(tmp, status_file)
PY
if [[ $? -ne 0 ]]; then
    echo "error writing the ingestion status to ${STATUS_FILE}"
    exit 1
fi

exit "${FAILED}"
