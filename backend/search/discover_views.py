"""GET /api/discover/ and /api/discover/summary/."""

import logging
import uuid
from dataclasses import dataclass
from typing import Optional

from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from utils.keycloak_auth import get_current_user

from . import discover, results
from .views import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, _query_parameter

logger = logging.getLogger(__name__)


@dataclass
class Params:
    type_name: str
    domain: Optional[str]
    page: int
    page_size: int


def parse(query_params) -> Params:
    type_name = str(query_params.get("type") or "data_product").strip()
    if type_name not in discover.TYPES:
        raise ValueError(f"unknown type: {type_name}")
    domain = str(query_params.get("domain") or "").strip() or None
    if domain:
        if type_name != "data_product":
            raise ValueError("domain is only supported for data_product")
        try:
            domain = str(uuid.UUID(domain))
        except ValueError:
            raise ValueError("domain must be a uuid") from None
    try:
        page = int(query_params.get("page") or 1)
        page_size = int(query_params.get("page_size") or DEFAULT_PAGE_SIZE)
    except ValueError:
        raise ValueError("page and page_size must be integers") from None
    if page < 1 or page_size < 1:
        raise ValueError("page and page_size must be at least 1")
    return Params(type_name, domain, page, min(page_size, MAX_PAGE_SIZE))


class CallerView(APIView):
    # The search's own scope (SPEED-1594); each type stays behind its own scope in results.build.
    keycloak_scopes = {"GET": "search:read"}

    def caller(self, request):
        current_user = get_current_user(request)
        if current_user is None:
            return None, Response({"detail": "Not authenticated."}, status=status.HTTP_401_UNAUTHORIZED)
        try:
            return results.caller_of(request, current_user), None
        except Exception:
            logger.exception("The permission lookup for discover failed; denying")
            return None, Response({"detail": "Permission lookup failed."}, status=status.HTTP_403_FORBIDDEN)


class DiscoverView(CallerView):
    @swagger_auto_schema(
        operation_summary="Browse business objects visible to the caller",
        tags=["Discover"],
        manual_parameters=[
            _query_parameter("type", "One of: " + ", ".join(discover.TYPES)),
            _query_parameter("domain", "A domain id; data products only"),
            _query_parameter("page", "1-based page", openapi.TYPE_INTEGER),
            _query_parameter("page_size", f"Objects per page, at most {MAX_PAGE_SIZE}", openapi.TYPE_INTEGER),
        ],
        responses={200: openapi.Response(description="The authorized objects and page")},
    )
    def get(self, request):
        caller, error = self.caller(request)
        if error:
            return error
        try:
            params = parse(request.query_params)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        directory = results.directory_of(caller) if params.type_name in {"organization", "team"} else None
        authorized = discover.authorized_hits(params.type_name, caller, directory)
        hits = discover.in_domain(authorized.hits, params.domain)
        start = (params.page - 1) * params.page_size
        page = hits[start : start + params.page_size]
        results.settle_rows(page, caller, directory)
        discover.add_access_statuses(page, caller)
        return Response(
            {
                "type": params.type_name,
                "total": len(hits),
                "truncated": authorized.truncated,
                "incomplete": authorized.incomplete,
                "results": page,
                "page": params.page,
                "page_size": params.page_size,
            }
        )


class DiscoverSummaryView(CallerView):
    @swagger_auto_schema(
        operation_summary="Count business objects and data-product domains visible to the caller",
        tags=["Discover"],
        responses={200: openapi.Response(description="Authorized per-type counts and domains")},
    )
    def get(self, request):
        caller, error = self.caller(request)
        if error:
            return error
        summaries = []
        product_hits = []
        products_truncated = False
        incomplete = False
        directory = results.directory_of(caller)
        for type_name in discover.TYPES:
            total, truncated, hits, type_incomplete = discover.count(type_name, caller, directory)
            summaries.append({"type": type_name, "count": total, "truncated": truncated, "incomplete": type_incomplete})
            incomplete = incomplete or type_incomplete
            if type_name == "data_product":
                product_hits = hits
                products_truncated = truncated
        return Response(
            {
                "types": summaries,
                "domains": discover.domains_of(product_hits, products_truncated),
                "incomplete": incomplete,
            }
        )
