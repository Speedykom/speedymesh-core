from django.core.management.base import BaseCommand

from gis_embed.grants import delete_expired_grants


class Command(BaseCommand):
    help = "Delete expired GIS embed grants."

    def handle(self, *args, **options):
        deleted = delete_expired_grants()
        self.stdout.write(f"Deleted {deleted} expired GIS embed grant(s).")
