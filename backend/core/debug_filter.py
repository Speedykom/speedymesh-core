import re

from django.views.debug import SafeExceptionReporterFilter


class RedisSafeReporterFilter(SafeExceptionReporterFilter):
    """Django's default list, plus the settings that carry a Redis URL with its password."""

    hidden_settings = re.compile(
        "API|AUTH|TOKEN|KEY|SECRET|PASS|SIGNATURE|HTTP_COOKIE|CHANNEL_LAYERS|REDIS_URL", flags=re.I
    )
