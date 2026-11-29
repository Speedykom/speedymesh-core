"""Switch a dataspace connector off at once, or back on (SPEED-1834).

The platform operator's one action against a compromised or misbehaving
connector of its own deployment::

    manage.py switch_dataspace_connector --client-id <client ID> --off --reason "<why>"
    manage.py switch_dataspace_connector --client-id <client ID> --on

Off: the connector's next call is refused (403), with no redeploy, and an
accepted transfer that has not started sending is stopped. Its tenant mapping
is kept, so ``--on`` restores exactly what it served. Each switch is audited
with the actor ``manage.py`` and the reason, and the tenants it serves are
told. Never a way to block a tenant's sharing choice (SPEED-1849).
"""

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from dataspace.models import DataspaceConnector
from dataspace.signals import COMMAND_ACTOR, scope_actor


class Command(BaseCommand):
    help = (
        "Switch a dataspace connector off at once (--off --reason), or back on (--on). Off, its next call "
        "on the Adapter API is refused with no redeploy. Audited as DATASPACE_CONNECTOR_SWITCHED_OFF or _ON "
        "with actor 'manage.py'; the tenants it serves are told."
    )

    def add_arguments(self, parser):
        parser.add_argument("--client-id", required=True, help="Keycloak client ID of the connector.")
        switch = parser.add_mutually_exclusive_group(required=True)
        switch.add_argument("--off", action="store_true", help="Switch the connector off.")
        switch.add_argument("--on", action="store_true", help="Switch the connector back on.")
        parser.add_argument("--reason", default="", help="Why it is switched off. Required with --off.")

    def handle(self, *args, **options):
        client_id = options["client_id"]
        with scope_actor(COMMAND_ACTOR), transaction.atomic():
            connector = DataspaceConnector.objects.select_for_update().filter(client_id=client_id).first()
            if connector is None:
                raise CommandError(f"No dataspace connector {client_id}. No change was made.")
            if options["off"]:
                if not connector.enabled:
                    self.stdout.write(f"connector {client_id} is already switched off")
                    return
                try:
                    connector.mark_switched_off(options["reason"])
                except ValueError as exc:
                    raise CommandError(f"{exc} No change was made.") from exc
                verb = "switched off"
            else:
                if connector.enabled:
                    self.stdout.write(f"connector {client_id} is already switched on")
                    return
                connector.mark_switched_on()
                verb = "switched back on"
            connector.save(update_fields=DataspaceConnector.SWITCH_FIELDS)
        self.stdout.write(f"connector {client_id} {verb}")
