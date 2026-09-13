import os
# Enable MapBox maps
# The key is deployment configuration: set MAPBOX_API_KEY in the Superset
# environment. No default, so no credential lives in the code.
MAPBOX_API_KEY = os.getenv('MAPBOX_API_KEY', '')

FEATURE_FLAGS = {
    "THUMBNAILS": True,
    "LISTVIEWS_DEFAULT_CARD_VIEW": True,
    "THUMBNAILS_SQLA_LISTENERS": True
}
