import logging

from django.core.management.base import BaseCommand

from tag.models import Tag  # Adjust the import path to match your app structure

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Add predefined tags to the database"

    def handle(self, *args, **kwargs):
        # Predefined tags
        predefined_tags = ["healthcare", "analytics", "public health", "veterinary", "epidemiology"]

        # Check if the tags already exist
        existing_tags = Tag.objects.filter(name__in=predefined_tags)
        existing_tag_names = set(existing_tags.values_list("name", flat=True))

        # Filter out tags that already exist
        new_tags = [tag for tag in predefined_tags if tag not in existing_tag_names]

        if not new_tags:
            logger.info("All predefined tags already exist. No new tags to create.")
            return

        # Create the new tags
        for tag in new_tags:
            Tag.objects.create(name=tag)
            logger.info(f"Created tag: {tag}")

        logger.info("Successfully added predefined tags to the database.")
