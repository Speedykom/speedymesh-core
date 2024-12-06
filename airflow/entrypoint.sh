#!/bin/bash

touch /tmp/restore_airflow/data.txt;
echo '/bin/bash /tmp/restore_airflow/restore_airflow.sh' > /tmp/restore_airflow/data.txt;
if [ -d "$RESTORE_DB" ]; then
  echo '/bin/bash /tmp/restore_airflow/restore_airflow.sh' > /tmp/restore_airflow/data.txt;
fi
