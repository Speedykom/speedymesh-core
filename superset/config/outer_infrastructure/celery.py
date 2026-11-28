import os
from .cache import REDIS_URL

# Default prefork pool size when SUPERSET_WORKER_CONCURRENCY is unset.
DEFAULT_WORKER_CONCURRENCY = 2


class CeleryConfig:
    broker_url = f'{REDIS_URL}/0'
    imports = ('superset.sql_lab', 'superset.tasks', 'superset.tasks.thumbnails')
    result_backend = f'{REDIS_URL}/0'
    # One task reserved per process: with acks_late, reserved tasks come back after a crash.
    worker_prefetch_multiplier = 1
    task_acks_late = True
    # Bounded by the container's memory limit, not the host's CPU count (SPEED-1927):
    # each process can run its own headless Chromium for a thumbnail.
    # Set this value through the service environment.
    worker_concurrency = int(os.environ.get("SUPERSET_WORKER_CONCURRENCY", "").strip()
                             or DEFAULT_WORKER_CONCURRENCY)

CELERY_CONFIG = CeleryConfig
