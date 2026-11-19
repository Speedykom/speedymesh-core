import logging

from django.core.management.base import BaseCommand

from data_product.models import DataProduct
from utils.keycloak_auth import get_keycloak_admin

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = (
        "Fill missing usernames on the canonical owner stored in each data product. "
        "The command is a dry run unless --apply is supplied."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--apply",
            action="store_true",
            help="Write resolved owner usernames. Without this flag, only report changes.",
        )

    def handle(self, *args, **options):
        apply_changes = options["apply"]
        admin = None
        users = {}
        changed = existing = skipped = 0

        for product in DataProduct.objects.only("id", "name", "team").order_by("id").iterator():
            owner_index, owner = _canonical_owner(product.team)
            if owner is None:
                skipped += 1
                self.stdout.write(self.style.WARNING(f"{product.name}: no owner with an id; skipped"))
                continue
            if str(owner.get("username") or "").strip():
                existing += 1
                continue

            owner_id = str(owner["id"])
            if owner_id not in users:
                try:
                    if admin is None:
                        admin = get_keycloak_admin()
                    users[owner_id] = admin.get_user(owner_id) or {}
                except Exception as exc:
                    logger.warning("Could not resolve data product owner %s: %s", owner_id, type(exc).__name__)
                    users[owner_id] = {}

            username = str(users[owner_id].get("username") or "").strip()
            if not username:
                skipped += 1
                self.stdout.write(self.style.WARNING(f"{product.name}: owner {owner_id} not found; skipped"))
                continue

            changed += 1
            if not apply_changes:
                self.stdout.write(f"{product.name}: would set owner username to {username}")
                continue

            team = dict(product.team)
            members = list(team.get("members") or [])
            updated_owner = dict(owner)
            updated_owner["username"] = username
            members[owner_index] = updated_owner
            team["members"] = members
            product.team = team
            product.save(update_fields=["team"])
            self.stdout.write(self.style.SUCCESS(f"{product.name}: set owner username to {username}"))

        mode = "applied" if apply_changes else "dry run"
        self.stdout.write(
            f"owner username backfill ({mode}): {changed} {'updated' if apply_changes else 'would update'}, "
            f"{existing} already populated, {skipped} skipped"
        )


def _canonical_owner(team):
    if not isinstance(team, dict):
        return None, None
    for index, member in enumerate(team.get("members") or []):
        if isinstance(member, dict) and member.get("role") == "owner" and member.get("id"):
            return index, member
    return None, None
