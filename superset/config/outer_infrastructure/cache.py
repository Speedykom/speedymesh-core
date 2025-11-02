from superset.superset_typing import CacheConfig
from flask_caching.backends.rediscache import RedisCache
import redis
import os
from ..env import DOMAIN_SUFFIX
# Redis connection
REDIS_HOST = os.getenv("REDIS_HOST", "superset_cache")
REDIS_PORT = os.getenv("REDIS_PORT", "6379")

# Flask Sessions (Redis-backed)
SESSION_TYPE = "redis"
SESSION_REDIS = redis.Redis(host=REDIS_HOST, port=REDIS_PORT, db=3)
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
    "password": "",
    "db": 0,
    "ssl": False
}

# Application Caching
FILTER_STATE_CACHE_CONFIG: CacheConfig = {
    "CACHE_TYPE": "RedisCache",
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'filter_',
    'CACHE_REDIS_URL': f'redis://{REDIS_HOST}:{REDIS_PORT}/0'
}

EXPLORE_FORM_DATA_CACHE_CONFIG: CacheConfig = {
    "CACHE_TYPE": "RedisCache",
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'Chart_',
    'CACHE_REDIS_URL': f'redis://{REDIS_HOST}:{REDIS_PORT}/1'
}

DATA_CACHE_CONFIG: CacheConfig = {
    "CACHE_TYPE": "RedisCache",
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'data_',
    'CACHE_REDIS_URL': f'redis://{REDIS_HOST}:{REDIS_PORT}/2'
}

THUMBNAIL_CACHE_CONFIG: CacheConfig = {
    'CACHE_TYPE': 'RedisCache',
    'CACHE_DEFAULT_TIMEOUT': 86400,
    'CACHE_KEY_PREFIX': 'thumbnail_',
    'CACHE_REDIS_URL': f'redis://{REDIS_HOST}:{REDIS_PORT}/0'
}

# Query Results Backend
RESULTS_BACKEND = RedisCache(host=REDIS_HOST, port=REDIS_PORT, key_prefix='superset_results')
