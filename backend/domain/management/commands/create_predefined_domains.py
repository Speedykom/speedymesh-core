import logging

from django.core.management.base import BaseCommand

from domain.models import Domain

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Add predefined domains to the database"

    def handle(self, *args, **kwargs):
        # Predefined domains
        predefined_domains = [
            "Animal Health",
            "Human Health",
            "Environmental Health",
        ]

        # Check if the domains already exist
        existing_domains = Domain.objects.filter(name__in=predefined_domains)
        existing_domain_names = set(existing_domains.values_list("name", flat=True))

        # Filter out domains that already exist
        new_domains = [domain for domain in predefined_domains if domain not in existing_domain_names]

        if not new_domains:
            logger.info("All predefined domains already exist. No new domains to create.")
            return

        # Create Domain objects
        domain_objs = [Domain(name=domain) for domain in new_domains]
        Domain.objects.bulk_create(domain_objs)

        # Log creations
        for domain in new_domains:
            logger.info(f"Created domain: {domain}")

        logger.info("Successfully added predefined domains to the database.")
