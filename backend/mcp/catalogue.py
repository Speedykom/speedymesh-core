"""The tool catalogue Core's MCP allow-list and audit rows read (SPEED-1361, ADR §7).

Core keeps its catalogue in ``backend/mcp/tool_catalogue.json``.
Core builds ``MCP_ALLOWED_ENDPOINTS`` from it, so a tool that
is not in the catalogue cannot be called and an allow-list entry without a tool
cannot exist.

Only reads the file: no Django models, so ``core.settings`` can import it while
the app registry is still loading.
"""

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

CATALOGUE_PATH = Path(__file__).resolve().parent / "tool_catalogue.json"


@lru_cache
def catalogue() -> dict[str, Any]:
    return json.loads(CATALOGUE_PATH.read_text())


def tools() -> list[dict[str, Any]]:
    return list(catalogue()["tools"])


def allowed_endpoints() -> list[tuple[str, str, str]]:
    """``(method, path regex without the leading slash, MCP scope)`` per tool endpoint."""
    return [
        (endpoint["method"], endpoint["pattern"], tool["scope"]) for tool in tools() for endpoint in tool["endpoints"]
    ]


def tool_for(method: str, path: str) -> dict[str, Any] | None:
    """The tool that declares this method and path, or None when no tool does."""
    path = path.lstrip("/")
    for tool in tools():
        for endpoint in tool["endpoints"]:
            if endpoint["method"] == method and re.fullmatch(endpoint["pattern"], path):
                return tool
    return None
