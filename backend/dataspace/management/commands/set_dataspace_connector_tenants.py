"""Map a dataspace connector to the tenants it serves (SPEED-1288).

An allow-listed connector serves no tenants until it is mapped::

    manage.py set_dataspace_connector_tenants --client-id <client ID> \
        --tenant <org_name> [--tenant ...] [--remove]

Creates the connector row if needed, maps (or with ``--remove`` unmaps) the
named tenants, prints the resulting scope, and fails on an unknown tenant, or
on ``--remove`` for a connector that has no row, before touching anything.
All of it runs in one transaction, audited with the actor ``manage.py``.
"""

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from dataspace.models import DataspaceConnector
from dataspace.signals import COMMAND_ACTOR, scope_actor
from tenant_mgmt.models import SovereignTenant


class Command(BaseCommand):
    help = (
        "Map a dataspace connector to the tenants it serves, or unmap them (--remove). "
        "The Adapter API serves a connector only the assets of the tenants mapped here; "
        "an allow-listed connector with no mapping serves nothing (SPEED-1288). Every "
        "change is audited as DATASPACE_CONNECTOR_SCOPE_CHANGED with actor 'manage.py'."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--client-id",
            required=True,
            help="Keycloak client ID of the connector (its client-credentials client).",
        )
        parser.add_argument(
            "--tenant",
            action="append",
            dest="tenants",
            required=True,
            metavar="ORG_NAME",
            help="Org name of a sovereign tenant. Repeatable.",
        )
        parser.add_argument(
            "--remove",
            action="store_true",
            help="Unmap the named tenants from the connector instead of mapping them.",
        )

    def handle(self, *args, **options):
        # One transaction, so a failure part-way leaves neither a half-applied
        # mapping nor its audit rows.
        with scope_actor(COMMAND_ACTOR), transaction.atomic():
            self._apply(options)

    def _apply(self, options):
        client_id = options["client_id"]
        org_names = options["tenants"]
        remove = options["remove"]

        tenants = {tenant.org_name: tenant for tenant in SovereignTenant.objects.filter(org_name__in=set(org_names))}
        unknown = sorted({name for name in org_names if name not in tenants})
        if unknown:
            # Fail before any change: a half-applied mapping withholds a
            # tenant's catalogue (SPEED-1288).
            raise CommandError(f"Unknown tenant(s): {', '.join(unknown)}. No change was made.")

        if remove and not DataspaceConnector.objects.filter(client_id=client_id).exists():
            # Unmapping from a connector that serves nothing must not create
            # its row as a side effect.
            raise CommandError(f"No dataspace connector {client_id}. No change was made.")

        connector, created = DataspaceConnector.objects.get_or_create(client_id=client_id)
        selected = [tenants[name] for name in dict.fromkeys(org_names)]
        if remove:
            connector.tenants.remove(*selected)
            verb = "unmapped"
        else:
            connector.tenants.add(*selected)
            verb = "mapped"

        served = list(connector.tenants.order_by("org_name").values_list("org_name", flat=True))
        self.stdout.write(
            f"connector {client_id}{' (created)' if created else ''}: "
            f"{verb} {', '.join(tenant.org_name for tenant in selected)}"
        )
        self.stdout.write(f"served tenants: {', '.join(served) if served else '(none)'}")
