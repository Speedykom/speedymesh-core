#!/bin/bash

# # Specify the directory to watch for changes
WATCH_DIR="/home"

# Verify if /files exists
if [ ! -d "/files" ]; then
  mkdir -p "/files"
fi

echo "Running watcher..."

# -d -o /files/watchRuns.txt
inotifywait -m -r "/home" -e create | while read event; do
  # Run the chmod command on the modified file
  chmod -R 777 "${WATCH_DIR}"
  echo "Got a change" >> /files/watchRuns.txt
done
