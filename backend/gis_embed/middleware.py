from .views import NO_STORE

GIS_PATH_PREFIXES = ("/api/gis/", "/api/internal/v1/gis/")


class GISNoStoreMiddleware:
    """Never let a browser or intermediary cache an answer from a GIS route.

    The views mark their own answers. This covers the ones produced before a
    view runs: the 401, 403 and 503 of the Keycloak middleware, the module-off
    404 of the app-control middleware and the router's 404, plus a 500 that
    escapes the view.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path.startswith(GIS_PATH_PREFIXES):
            for header, value in NO_STORE.items():
                response[header] = value
        return response
