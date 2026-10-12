"""GET owner profiles without exposing hidden directory entries or objects."""

from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response

from . import profiles
from .discover_views import CallerView
from .views import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, _query_parameter


def parse_page(query_params):
    try:
        page = int(query_params.get("page") or 1)
        page_size = int(query_params.get("page_size") or DEFAULT_PAGE_SIZE)
    except ValueError:
        raise ValueError("page and page_size must be integers") from None
    if page < 1 or page_size < 1:
        raise ValueError("page and page_size must be at least 1")
    return page, min(page_size, MAX_PAGE_SIZE)


class ProfileView(CallerView):
    profile_type = ""

    @swagger_auto_schema(
        operation_summary="Read a visible owner profile and its visible objects",
        tags=["Profiles"],
        manual_parameters=[
            _query_parameter("page", "1-based page", openapi.TYPE_INTEGER),
            _query_parameter("page_size", f"Objects per section, at most {MAX_PAGE_SIZE}", openapi.TYPE_INTEGER),
        ],
        responses={
            200: "The visible profile and caller-authorized owned objects",
            404: "The profile is absent or not visible to the caller",
        },
    )
    def get(self, request, identifier):
        caller, error = self.caller(request)
        if error:
            return error
        try:
            page, page_size = parse_page(request.query_params)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        resolved = profiles.resolve(self.profile_type, identifier, caller)
        if resolved is None:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        subject, header = resolved
        objects, incomplete = profiles.objects_of(subject, caller, page, page_size)
        return Response(
            {
                "profile": header,
                "objects": objects,
                "incomplete": incomplete,
                "page": page,
                "page_size": page_size,
            }
        )
