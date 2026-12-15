import os
from .cache import REDIS_URL

# On for prod and dev, in any case.
RATELIMIT_ENABLED = (os.environ.get("SUPERSET_ENV") or "").strip().lower() in ("prod", "production", "dev", "development")

# General application rate limit
RATELIMIT_APPLICATION = "3000 per minute"

# Authentication limits
AUTH_RATE_LIMITED = True
AUTH_RATE_LIMIT = "60 per minute"

# Redis storage for distributed rate limiting
RATELIMIT_STORAGE_URI = f'{REDIS_URL}/0'
