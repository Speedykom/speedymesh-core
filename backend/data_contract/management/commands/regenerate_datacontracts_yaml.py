import io
import logging
import os

from django.core.management.base import BaseCommand
from django.utils import timezone
from minio.error import S3Error

from data_contract.models import DataContract
from utils.yaml_generator import DataContractYamlGenerator
from utils.minio import client

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    """
    Regenerate and (re)upload YAML definitions for all DataContracts to MinIO.

    - Uses DataContractYamlGenerator to build the YAML content from the DB.
    - Derives an "owner key" from DataContract.team.members where role == "owner".
    - Builds the MinIO object name:
        f"{owner_key}/{data_contract.name}/{data_contract.name}.yaml"
    - Overwrites existing YAML objects.
    """

    help = "Regenerate YAML files for all DataContracts and upload them to MinIO."

    def add_arguments(self, parser):
        parser.add_argument(
            "--bucket",
            dest="bucket_name",
            default=os.getenv("DATA_CONTRACTS_BUCKET") or "data-contracts",
            help="MinIO bucket name to store data data_contract YAML files.",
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

        generator = DataContractYamlGenerator()
        queryset = DataContract.objects.all().order_by("id")
        total = queryset.count()

        if total == 0:
            self.stdout.write("No DataContracts found. Nothing to regenerate.")
            return

        self.stdout.write(
            self.style.MIGRATE_HEADING(
                f"Regenerating YAML for {total} DataContract(s) into bucket '{bucket_name}'..."
            )
        )

        success_count = 0
        error_count = 0

        for idx, data_contract in enumerate(queryset, start=1):
            dc_label = f"{data_contract.id} ({data_contract.name})"
            try:
                owner_key = self._get_owner_key(data_contract)
                if not owner_key:
                    # Explicitly treat "no owner" as an error, as you wanted
                    raise ValueError(
                        "No owner with role 'owner' found in team.members; "
                        "cannot build stable object path."
                    )

                object_name = self._build_object_name(owner_key, data_contract)

                yaml_string = generator.generateODCSDataContractYaml(data_contract)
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
                        f"[{idx}/{total}] Regenerated YAML for DataContract {dc_label} -> {object_name}"
                    )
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
        self.stdout.write(f"  Successful: {success_count}")
        self.stdout.write(f"  Failed:     {error_count}")

        if error_count > 0:
            raise SystemExit(1)

    # -------------------------------------------------------------
    # Helpers
    # -------------------------------------------------------------

    def _get_owner_key(self, data_contract) -> str | None:
        """
        Retrieve the "owner key" to be used in the object path.

        1) team where role == "owner" → member["userID"]
        2) If owner not found return None
        """
        team = getattr(data_contract, "team", []) or []

        # Check members for role == "owner"
        for member in team:
            if not isinstance(member, dict):
                continue
            if member.get("role") == "owner" and member.get("userID"):
                return str(member["userID"])
            
        # No owner found
        return None


    def _build_object_name(self, owner_key: str, data_contract) -> str:
        """
        Build MinIO object key.

        Pattern:
            f"{owner_key}/{data_contract.name}/{data_contract.name}.yaml"
        """
        name = str(data_contract.name)
        return f"{owner_key}/{name}/{name}.yaml"
