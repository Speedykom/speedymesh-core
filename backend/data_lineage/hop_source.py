"""Locates and reads the ``.hpl`` behind a data product.

The facts are already on disk, so this only has to find them:

* ``Pipeline`` records the owner and the exact MinIO path of every pipeline the
  platform created, which is the authoritative answer.
* ``DataProduct.data_pipeline`` names the pipeline a product is built from, with
  or without the ``.hpl`` suffix.
* The object itself lives in the ``pipelines`` bucket under
  ``pipelines-created/<owner_id>/<stem>/<stem>.hpl`` -- the same location
  ``airflow/plugins/speedymesh/pipeline_download.py`` fetches it from.

Every lookup here is best effort. A product with no pipeline behind it, a
pipeline whose object has been removed, or MinIO being down must all leave the
lineage view rendering its topology, never fail the request.
"""

from __future__ import annotations

import logging
import re
from typing import Optional

from utils.pipeline_names import strip_hpl_suffix

from .hop_pipeline import external_file_stem

logger = logging.getLogger(__name__)

PIPELINES_BUCKET = "pipelines"
CREATED_PREFIX = "pipelines-created"

__all__ = ["locate", "read", "pipeline_stem", "object_path", "external_file_stem"]

# Mirrors dag_factory/schema.py _PIPELINE_FILE, which is what actually gets
# stored; anything else is not a pipeline name and is not worth a MinIO round
# trip, let alone interpolating into an object path.
_PIPELINE_STEM = re.compile(r"^[A-Za-z0-9._-]{1,116}$")

# A .hpl is XML a user authored. Read a bounded amount of it.
MAX_PIPELINE_BYTES = 8 * 1024 * 1024


def pipeline_stem(name) -> Optional[str]:
    """Return the pipeline file stem for ``name``, or None when it is not one."""
    if not isinstance(name, str):
        return None
    stem = strip_hpl_suffix(name.strip())
    return stem if _PIPELINE_STEM.match(stem) else None


def object_path(owner_id: str, stem: str) -> str:
    return f"{CREATED_PREFIX}/{owner_id}/{stem}/{stem}.hpl"


def locate(data_product) -> Optional[tuple]:
    """Return ``(bucket, object_path, pipeline_file)`` for a product, or None.

    ``Pipeline.minio_path`` is preferred over a path built from the product,
    because it is the authoritative, recorded location. The lookup is scoped
    to the product's owner: pipeline names are unique per owner, not
    globally (see ``Pipeline.Meta.unique_together``), so matching by name
    alone could pick a different owner's newer, same-named pipeline and leak
    their MinIO path and lineage into this product's view.
    """
    stem = pipeline_stem(getattr(data_product, "data_pipeline", None))
    if stem is None:
        return None

    try:
        owner_id = data_product.owner_id
    except Exception:
        owner_id = None

    record = None
    if owner_id:
        from pipeline.models import Pipeline

        try:
            record = Pipeline.objects.filter(name=stem, owner_id=owner_id).order_by("-created").first()
        except Exception:  # pragma: no cover - a DB problem is not a lineage problem
            logger.warning("Could not look up pipeline %s", stem, exc_info=True)
            record = None

    if record is not None and record.minio_path:
        return PIPELINES_BUCKET, record.minio_path, f"{stem}.hpl"

    if not owner_id:
        return None
    return PIPELINES_BUCKET, object_path(str(owner_id), stem), f"{stem}.hpl"


def read(bucket: str, path: str, client=None) -> Optional[str]:
    """Fetch a pipeline document from MinIO. None when it cannot be read."""
    if client is None:
        from storage.config import MinioClient

        client = MinioClient

    response = None
    try:
        response = client.get_object(bucket, path)
        return response.read(MAX_PIPELINE_BYTES).decode("utf-8", errors="replace")
    except Exception:
        logger.info("Hop pipeline %s/%s could not be read for lineage", bucket, path, exc_info=True)
        return None
    finally:
        if response is not None:
            try:
                response.close()
                response.release_conn()
            except Exception:  # pragma: no cover - nothing useful to do here
                pass
