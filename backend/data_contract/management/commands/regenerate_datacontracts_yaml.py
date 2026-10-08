import logging

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone
from minio.error import S3Error

from data_contract.models import DataContract
from data_contract.versioning import data_contract_object_name, document_checksum, same_content, upload_document
from utils.minio import client

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    """
    Re-upload each data contract's current version YAML to MinIO.

    - Uploads the stored snapshot of the current data contract version, so the
      content is never re-derived and no new data contract version is created.
    - Skips data contracts whose latest MinIO object already matches the
      snapshot (same checksum, or same content in another key order), so no
      new MinIO version and no revalidation webhook.
    - Writes to the same object name the API uses: "{name}/{name}.yaml".
    """

    help = "Re-upload the current version YAML of every data contract to MinIO when it differs."

    def add_arguments(self, parser):
        parser.add_argument(
            "--bucket",
            dest="bucket_name",
            default=settings.DATA_CONTRACTS_BUCKET_NAME,
            help="MinIO bucket name to store data contract YAML files.",
        )

    def handle(self, *args, **options):
        bucket_name = options["bucket_name"]

        # Ensure bucket exists (or create it)
        try:
            if not client.bucket_exists(bucket_name):
                self.stdout.write(self.style.WARNING(f"Bucket '{bucket_name}' does not exist. Creating it..."))
                client.make_bucket(bucket_name)
        except S3Error as e:
            msg = f"MinIO error while ensuring bucket '{bucket_name}': {e}"
            logger.error(msg)
            raise SystemExit(msg) from e

        queryset = DataContract.objects.order_by("id")
        total = queryset.count()

        if total == 0:
            self.stdout.write("No DataContracts found. Nothing to regenerate.")
            return

        self.stdout.write(
            self.style.MIGRATE_HEADING(f"Regenerating YAML for {total} DataContract(s) into bucket '{bucket_name}'...")
        )

        uploaded_count = 0
        unchanged_count = 0
        error_count = 0

        for idx, data_contract in enumerate(queryset, start=1):
            dc_label = f"{data_contract.id} ({data_contract.name})"
            object_name = data_contract_object_name(data_contract)
            try:
                current_version = data_contract.current_version
                if current_version is None:
                    raise ValueError(f"DataContract {dc_label} has no current version to upload.")

                latest_body, latest_version_id = self._read_latest(bucket_name, object_name)
                if latest_body is not None and (
                    document_checksum(latest_body) == current_version.checksum
                    or same_content(latest_body, current_version.document)
                ):
                    if current_version.minio_version_id is None and latest_version_id:
                        current_version.minio_version_id = latest_version_id
                        current_version.save(update_fields=["minio_version_id"])
                    unchanged_count += 1
                    self.stdout.write(f"[{idx}/{total}] Unchanged: DataContract {dc_label}")
                    continue

                current_version.minio_version_id = upload_document(
                    data_contract,
                    current_version.document,
                    bucket_name=bucket_name,
                    metadata={"regenerated": timezone.now().isoformat()},
                )
                current_version.save(update_fields=["minio_version_id"])

                uploaded_count += 1
                self.stdout.write(
                    self.style.SUCCESS(f"[{idx}/{total}] Regenerated YAML for DataContract {dc_label} -> {object_name}")
                )

            except S3Error as e:
                error_count += 1
                msg = f"[{idx}/{total}] MinIO error for DataContract {dc_label}: {e}"
                logger.error(msg)
                self.stderr.write(self.style.ERROR(msg))
            except Exception as e:
                error_count += 1
                msg = f"[{idx}/{total}] Unexpected error for DataContract {dc_label}: {e}"
                logger.exception(msg)
                self.stderr.write(self.style.ERROR(msg))

        self.stdout.write("")
        self.stdout.write(self.style.MIGRATE_HEADING("Regeneration summary:"))
        self.stdout.write(f"  Uploaded:   {uploaded_count}")
        self.stdout.write(f"  Unchanged:  {unchanged_count}")
        self.stdout.write(f"  Failed:     {error_count}")

        if error_count > 0:
            raise SystemExit(1)

    def _read_latest(self, bucket_name, object_name):
        """Return the latest object's text and MinIO version id, or (None, None) when it does not exist."""
        try:
            response = client.get_object(bucket_name, object_name)
        except S3Error as e:
            if e.code == "NoSuchKey":
                return None, None
            raise
        try:
            return response.read().decode("utf-8"), response.headers.get("x-amz-version-id")
        finally:
            response.close()
            response.release_conn()
