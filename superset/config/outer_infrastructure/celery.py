import os
from .cache import REDIS_HOST, REDIS_PORT

class CeleryConfig:
    broker_url = f'redis://{REDIS_HOST}:{REDIS_PORT}/0'
    imports = ('superset.sql_lab', 'superset.tasks', 'superset.tasks.thumbnails')
    result_backend = f'redis://{REDIS_HOST}:{REDIS_PORT}/0'
    worker_prefetch_multiplier = 10
    task_acks_late = True
    # Unset: Celery's default, one prefork process per CPU. The dev servers set
    # it low (through the service environment): four deployments share one host there.
    if os.environ.get("SUPERSET_WORKER_CONCURRENCY", "").strip():
        worker_concurrency = int(os.environ["SUPERSET_WORKER_CONCURRENCY"])

CELERY_CONFIG = CeleryConfig
