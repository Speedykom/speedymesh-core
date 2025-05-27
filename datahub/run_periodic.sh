#!/bin/bash

while ! curl -s "http://datahub-gms:8080/health" > /dev/null; do
    echo "waiting for datahub gms ..."
    sleep 30
done


echo "datahub GMS is live, starting ingestion loop..."

while true; do
    echo "##############################"
    echo "starting ingestion at $(date)"
    ./ingest_all_sources.sh
    echo "completed ingestion at $(date)"
    echo "##############################"    
    sleep 3600
done
