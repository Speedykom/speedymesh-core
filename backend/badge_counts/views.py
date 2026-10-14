import logging

from django.utils import timezone
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from access_request.models import AccessRequest
from badge_counts.models import BadgeSeen
from data_contract.visibility import GRANTED, contract_access
from data_product.models import DataProduct
from data_product.visibility import authorized_product_ids, narrow_to_team_tab, visible_products
from utils.keycloak_auth import get_current_user

logger = logging.getLogger(__name__)

Place = BadgeSeen.Place
DECIDED = [AccessRequest.Status.APPROVED, AccessRequest.Status.DENIED, AccessRequest.Status.REVOKED]


def _last_seen_by_place(user_id):
    """Return {place: seen_at} for the user.

    A place the user has never opened starts "now", so the first time they
    get a badge it counts from today and not from the whole history.
    """
    seen = {row.place: row.seen_at for row in BadgeSeen.objects.filter(user_id=user_id)}
    now = timezone.now()
    for place in Place.values:
        if place not in seen:
            BadgeSeen.objects.get_or_create(user_id=user_id, place=place, defaults={"seen_at": now})
            seen[place] = now
    return seen


def _my_requests(current_user):
    """Requests the user made themselves, or for their team as a team admin: the same set the Sent tab lists."""
    user_id = str(current_user["id"])
    mine = AccessRequest.objects.filter(requester=user_id)
    if "team_admin" in (current_user.get("roles") or []):
        team_ids = [str(t) for t in current_user.get("teams") or []]
        if team_ids:
            mine = mine | AccessRequest.objects.filter(requester_team__in=team_ids)
    return mine


class BadgeCounts(APIView):
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:read",
    }

    @staticmethod
    def _new_team_products(request, current_user, seen_at):
        """New products on the "Created by team" tab, counted exactly as that tab lists them.

        An organization admin's third tab is the organization tab, so there is no team
        badge for them. If the user's permissions cannot be read, the badge shows
        nothing rather than failing the whole request.
        """
        if not current_user.get("teams") or "organization_admin" in (current_user.get("roles") or []):
            return 0
        try:
            products = visible_products(authorized_product_ids(request))
        except Exception:
            logger.warning("Could not read the user's data product permissions for the badge", exc_info=True)
            return 0
        return narrow_to_team_tab(products, current_user).filter(created_at__gt=seen_at).count()

    @staticmethod
    def _new_granted_contracts(request, newly_granted):
        """New data contracts on the Data Contracts "Granted access" tab, counted as that tab lists them.

        Only the data contracts behind products whose request was approved since the user last
        looked, and that the user still reaches only through such a grant. If that cannot be read,
        the badge shows nothing rather than failing the whole request.
        """
        product_ids = [
            str(resource)
            for resource in newly_granted.filter(resource_type=AccessRequest.ResourceType.DATA_PRODUCT).values_list(
                "resource", flat=True
            )
        ]
        if not product_ids:
            return 0
        try:
            contract_ids = set()
            for product in DataProduct.objects.filter(id__in=product_ids).only("output_ports"):
                for port in product.output_ports if isinstance(product.output_ports, list) else []:
                    if isinstance(port, dict) and port.get("dataContractId"):
                        contract_ids.add(str(port["dataContractId"]).strip().lower())
            if not contract_ids:
                return 0
            access = contract_access(request)
        except Exception:
            logger.warning("Could not read the user's data contract access for the badge", exc_info=True)
            return 0
        return sum(1 for contract_id in contract_ids if access.get(contract_id) == GRANTED)

    @swagger_auto_schema(
        operation_summary="How many new things are waiting for the current user",
        tags=["Badge Counts"],
        responses={200: openapi.Response("Counts per sidebar place")},
    )
    def get(self, request):
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)

        user_id = str(current_user["id"])
        team_ids = [str(t) for t in current_user.get("teams") or []]
        seen = _last_seen_by_place(user_id)

        received = 0
        if team_ids:
            received = AccessRequest.objects.filter(
                resource_team=team_ids[0],
                status=AccessRequest.Status.PENDING,
                created_at__gt=seen[Place.REQUESTS_RECEIVED],
            ).count()

        mine = _my_requests(current_user)
        answered = mine.filter(status__in=DECIDED, updated_at__gt=seen[Place.REQUESTS_MINE]).distinct().count()
        granted = (
            mine.filter(status=AccessRequest.Status.APPROVED, updated_at__gt=seen[Place.PRODUCTS_GRANTED])
            .distinct()
            .count()
        )

        new_team_products = self._new_team_products(request, current_user, seen[Place.PRODUCTS_TEAM])
        new_granted_contracts = self._new_granted_contracts(
            request,
            mine.filter(status=AccessRequest.Status.APPROVED, updated_at__gt=seen[Place.CONTRACTS_GRANTED]).distinct(),
        )

        return Response(
            {
                "access_requests": {"received": received, "mine": answered},
                "data_products": {"team": new_team_products, "granted": granted},
                "data_contracts": {"granted": new_granted_contracts},
            },
            status=status.HTTP_200_OK,
        )

    @swagger_auto_schema(
        operation_summary="Mark a place as seen",
        tags=["Badge Counts"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["place"],
            properties={"place": openapi.Schema(type=openapi.TYPE_STRING, enum=Place.values)},
        ),
        responses={204: "Marked as seen", 400: "Unknown place"},
    )
    def post(self, request):
        current_user = get_current_user(request)
        if current_user is None:
            return Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)

        place = request.data.get("place")
        if place not in Place.values:
            return Response({"detail": "Unknown place."}, status=status.HTTP_400_BAD_REQUEST)

        BadgeSeen.objects.update_or_create(
            user_id=str(current_user["id"]), place=place, defaults={"seen_at": timezone.now()}
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
