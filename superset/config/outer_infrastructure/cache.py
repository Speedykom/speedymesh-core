from superset.superset_typing import CacheConfig
from flask_caching.backends.rediscache import RedisCache
import redis
import os
from urllib.parse import quote
from ..env import DOMAIN_SUFFIX
# Redis connection
REDIS_HOST = os.getenv("REDIS_HOST", "superset_cache")
REDIS_PORT = os.getenv("REDIS_PORT", "6379")
REDIS_USERNAME = os.getenv("REDIS_USERNAME") or None
REDIS_PASSWORD = os.getenv("REDIS_PASSWORD")
if not REDIS_PASSWORD or not REDIS_USERNAME:
    raise ValueError("REDIS_USERNAME and REDIS_PASSWORD are required for superset_cache")
# The named ACL user (SPEED-1783): Redis rejects a password sent to its passwordless default user.
REDIS_URL = f"redis://{quote(REDIS_USERNAME, safe='')}:{quote(REDIS_PASSWORD, safe='')}@{REDIS_HOST}:{REDIS_PORT}"

# Flask Sessions (Redis-backed)
SESSION_TYPE = "redis"
SESSION_REDIS = redis.Redis(host=REDIS_HOST, port=REDIS_PORT, username=REDIS_USERNAME, password=REDIS_PASSWORD, db=3)
SESSION_USE_SIGNER = True
SESSION_COOKIE_HTTPONLY = True
SESSION_PERMANENT = True
PERMANENT_SESSION_LIFETIME = 3600
SESSION_SERVER_SIDE = True
SESSION_COOKIE_SAMESITE = "None"
SESSION_COOKIE_SECURE = True
SESSION_COOKIE_DOMAIN = f".{DOMAIN_SUFFIX}"

# Async queries (real-time transport)
GLOBAL_ASYNC_QUERIES_TRANSPORT = "polling"
GLOBAL_ASYNC_QUERIES_REDIS_CONFIG = {
    "port": REDIS_PORT,
    "host": REDIS_HOST,
    "username": REDIS_USERNAME,
    "password": REDIS_PASSWORD,
    "db": 0,
    "ssl": False
}

# Application Caching
FILTER_STATE_CACHE_CONFIG: CacheConfig = {
    "CACHE_TYPE": "RedisCache",
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'filter_',
    'CACHE_REDIS_URL': f'{REDIS_URL}/0'
}

EXPLORE_FORM_DATA_CACHE_CONFIG: CacheConfig = {
    "CACHE_TYPE": "RedisCache",
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'Chart_',
    'CACHE_REDIS_URL': f'{REDIS_URL}/1'
}

DATA_CACHE_CONFIG: CacheConfig = {
    "CACHE_TYPE": "RedisCache",
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'data_',
    'CACHE_REDIS_URL': f'{REDIS_URL}/2'
}

THUMBNAIL_CACHE_CONFIG: CacheConfig = {
    'CACHE_TYPE': 'RedisCache',
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'thumbnail_',
    'CACHE_REDIS_URL': f'{REDIS_URL}/0'
}

# Query Results Backend
RESULTS_BACKEND = RedisCache(
    host=REDIS_HOST, port=REDIS_PORT, username=REDIS_USERNAME, password=REDIS_PASSWORD, key_prefix='superset_results'
)
