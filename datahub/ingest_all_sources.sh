#!/bin/bash
#
# Runs every scheduled recipe in ./datasources and records every outcome in a
# JSON status file, which the container healthcheck reads. Scheduled recipes
# continue after a failure; the exit code is non-zero if any failed.
# The Superset recipe is always skipped because the backend owns those entities.

FOLDER="./datasources"
STATUS_FILE="${DATAHUB_INGESTION_STATUS_FILE:-/tmp/datahub-ingestion-status.json}"

# for debugging please keep it there
datahub version

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

# The backend is the only writer of Superset dashboards and charts. Never let
# the periodic recipe become a second writer, regardless of flags or credentials.
skip_reason() {
    if [[ "$(basename "$1")" == "superset_ingestion.yaml" ]]; then
        echo "the backend is the only writer of Superset entities"
    fi
}

# one line per recipe: name, exit code, seconds, started, finished, skipped (1 or 0)
RESULTS="$(mktemp)"
trap 'rm -f "${RESULTS}"' EXIT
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
        datahub ingest -c "$file"
        rc=$?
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
