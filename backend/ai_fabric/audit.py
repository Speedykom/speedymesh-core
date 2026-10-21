"""Audit records of the governed DataLens decisions (SPEED-1349).

One structured line per decision on the ``ai_fabric.audit`` logger: key=value pairs,
lists as JSON, so a log pipeline can index them. A line names what was decided and
for whom (request, session, workspace, subject, products) and never carries data,
a URL or a token.
"""

import json
import logging
import re

logger = logging.getLogger(__name__)

#: What a value may look like to be written as it is: ids, versions, codes, numbers.
#: Anything else (a space, a newline, a quote, an equals sign, nothing at all) is a
#: JSON string, so a value a caller influences can never end the line or start another.
_PLAIN = re.compile(r"[A-Za-z0-9._:/@+-]+")


def _render(value) -> str:
    if isinstance(value, (list, tuple, dict)):
        return json.dumps(value, separators=(",", ":"))
    text = str(value)
    return text if _PLAIN.fullmatch(text) else json.dumps(text)


def audit_event(event: str, **fields) -> None:
    pairs = " ".join(f"{key}={_render(value)}" for key, value in fields.items())
    logger.info("event=%s %s", event, pairs)
