#!/bin/bash

FOLDER="./datasources"

# for debugging please keep it there
datahub version

for file in "$FOLDER"/*.yaml; do
    if [[ -f "$file" ]]; then
        echo "ingesting this $file... please wait"
        datahub ingest -c "$file"
        if [[ $? -ne 0 ]]; then
            echo "error encountered in $file, continuing... please wait"
        fi
    fi
done
