from rest_framework.throttling import ScopedRateThrottle, SimpleRateThrottle


class GISDecisionRateThrottle(ScopedRateThrottle):
    pass


class GISInvalidGrantRateThrottle(SimpleRateThrottle):
    scope = "gis_invalid_grant"

    def get_cache_key(self, request, view):
        principal_id = getattr(getattr(request, "user", None), "principal_id", None)
        if not principal_id:
            return None
        return self.cache_format % {"scope": self.scope, "ident": principal_id}
