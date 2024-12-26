#!/bin/sh

if [ "$DATABASE" = "postgres" ]
then
    echo "Waiting for postgres..."

    while ! nc -z $SQL_HOST $SQL_PORT; do
      sleep 0.1
    done

    echo "PostgreSQL started"
fi

python manage.py makemigrations
# Apply database migrations
#python manage.py flush --no-input
python manage.py migrate

# Run the custom management commands to add dummy data
python manage.py add_data_products
python manage.py add_data_contracts
python manage.py create_predefined_tags

exec "$@"
