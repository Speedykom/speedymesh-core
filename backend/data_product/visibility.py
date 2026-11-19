"""Which data products a user can see, and which of those sit on the
"Created by team" tab.

The product list and the "new team products" badge both read from here, so that
badge can never count something the "Created by team" tab would not show. The
other badges are built differently: the "granted" badge counts approved access
requests, the same rows its tab lists.
"""

from data_product.ids import valid_uuids
from data_product.models import DataProduct
from utils.keycloak_auth import get_user_dp_permissions


def authorized_product_ids(request):
    return [dataproduct.id for dataproduct in get_user_dp_permissions(request)]


def visible_products(authorized_ids):
    """Public products, plus the ones the user is authorized for."""
    return DataProduct.objects.filter(access_type="public") | DataProduct.objects.filter(id__in=authorized_ids)


def narrow_to_team_tab(products, current_user):
    """The "Created by team" tab: the user's teams' products, minus the ones they own."""
    team_ids = [str(t) for t in current_user.get("teams", [])]
    return products.filter(team_id__in=valid_uuids(team_ids)).exclude(owner_id__in=valid_uuids([current_user["id"]]))
