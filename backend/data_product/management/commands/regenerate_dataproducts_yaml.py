import io
import logging
import os

from django.core.management.base import BaseCommand
from django.utils import timezone
from minio.error import S3Error

from data_product.models import DataProduct
from utils.yaml_generator import DataProductYamlGenerator
from utils.minio import client

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    """
    Regenerate and (re)upload YAML definitions for all DataProducts to MinIO.

    - Uses DataProductYamlGenerator to build the YAML content from the DB.
    - Derives an "owner key" from the DataProduct.team.members where role == "owner",
      with sensible fallbacks.
    - Builds the MinIO object name:
        f"{owner_id}/{data_product.name}/{data_product.name}.yaml"
    - Overwrites existing YAML objects.
    """

    help = "Regenerate YAML files for all DataProducts and upload them to MinIO."

    def add_arguments(self, parser):
        parser.add_argument(
            "--bucket",
            dest="bucket_name",
            default=os.getenv("DATA_PRODUCTS_BUCKET") or "data-products",
            help="MinIO bucket name to store data product YAML files.",
        )

    def handle(self, *args, **options):
        bucket_name = options["bucket_name"]

        # Ensure bucket exists (or create it)
        try:
            if not client.bucket_exists(bucket_name):
                self.stdout.write(
                    self.style.WARNING(
                        f"Bucket '{bucket_name}' does not exist. Creating it..."
                    )
                )
                client.make_bucket(bucket_name)
        except S3Error as e:
            msg = f"MinIO error while ensuring bucket '{bucket_name}': {e}"
            logger.error(msg)
            raise SystemExit(msg)

        generator = DataProductYamlGenerator()
        queryset = DataProduct.objects.all().order_by("id")
        total = queryset.count()

        if total == 0:
            self.stdout.write("No DataProducts found. Nothing to regenerate.")
            return

        self.stdout.write(
            self.style.MIGRATE_HEADING(
                f"Regenerating YAML for {total} DataProduct(s) into bucket '{bucket_name}'..."
            )
        )

        success_count = 0
        error_count = 0

        for idx, data_product in enumerate(queryset, start=1):
            dp_label = f"{data_product.id} ({data_product.name})"
            try:
                owner_key = self._get_owner_key(data_product)
                if not owner_key:
                    raise ValueError(
                        f"No owner with role 'owner' found for DataProduct {dp_label}; "
                        "cannot build stable object path."
                    )

                object_name = self._build_object_name(owner_key, data_product)

                yaml_string = generator.generateDataProductYaml(data_product)
                yaml_bytes = yaml_string.encode("utf-8")
                yaml_file = io.BytesIO(yaml_bytes)
                length = len(yaml_bytes)
                yaml_file.seek(0)

                client.put_object(
                    bucket_name=bucket_name,
                    object_name=object_name,
                    data=yaml_file,
                    length=length,
                    content_type="application/x-yaml",
                    metadata={"regenerated": timezone.now().isoformat()},
                )

                success_count += 1
                self.stdout.write(
                    self.style.SUCCESS(
                        f"[{idx}/{total}] Regenerated YAML for DataProduct {dp_label} -> {object_name}"
                    )
                )

            except S3Error as e:
                error_count += 1
                msg = f"[{idx}/{total}] MinIO error for DataProduct {dp_label}: {e}"
                logger.error(msg)
                self.stderr.write(self.style.ERROR(msg))
            except Exception as e:
                error_count += 1
                msg = f"[{idx}/{total}] Unexpected error for DataProduct {dp_label}: {e}"
                logger.exception(msg)
                self.stderr.write(self.style.ERROR(msg))

        self.stdout.write("")
        self.stdout.write(self.style.MIGRATE_HEADING("Regeneration summary:"))
        self.stdout.write(f"  Successful: {success_count}")
        self.stdout.write(f"  Failed:     {error_count}")

        if error_count > 0:
            raise SystemExit(1)

    # -------------------------------------------------------------
    # Helpers
    # -------------------------------------------------------------

    def _get_owner_key(self, data_product) -> str | None:
        """
        Retrieve the "owner key" for a DataProduct.

        1) Look into team.members for a member with role == "owner" → member["id"]
        2) If no owner found, return None, but log debug info.
        """
        team = getattr(data_product, "team", {})
        
        if not team:
            logger.debug(f"DataProduct {data_product.id} ({data_product.name}) has no team.")
            return None

        members = team.get("members", [])
        if not members:
            logger.debug(f"DataProduct {data_product.id} ({data_product.name}) has an empty members list.")
            return None

        for member in members:
            if not isinstance(member, dict):
                logger.debug(f"Skipping non-dict member in DataProduct {data_product.id}: {member}")
                continue
            if member.get("role") == "owner":
                owner_id = member.get("id")
                if owner_id:
                    logger.debug(f"Found owner for DataProduct {data_product.id}: {owner_id}")
                    return str(owner_id)
                else:
                    logger.debug(f"Member with role 'owner' has no 'id': {member}")
        logger.debug(f"No owner with role 'owner' found for DataProduct {data_product.id} ({data_product.name}). Team: {team}")
        return None

    
    def _build_object_name(self, owner_key: str, data_product) -> str:
        """
        Build MinIO object key.

        Mirrors the pattern used in the create endpoint:
            f"{owner_id}/{data_product.name}/{data_product.name}.yaml"
        """
        name = str(data_product.name)
        return f"{owner_key}/{name}/{name}.yaml"
