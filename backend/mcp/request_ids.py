"""The ids that join the three records of one assistant action (SPEED-1991, RFC 0011 step 1).

One tool call leaves a log line, Core's audit rows and, at AI Governance, a call
event. They are joined by the **parent request id**: the id of the tool call,
minted by the MCP server (``mcp-<hex>``) and sent as ``X-Request-ID``.

One tool call can make several Core requests under that parent id (``users.me``
reads the realm role and the teams), and Governance records each admitted request
once under its own id. Core therefore sends Governance two things:

* ``request_id``: the *call id*, the parent id plus ``SEPARATOR`` plus a suffix
  unique to the Core request, so Governance's one-event-per-id rule holds; and
* ``parent_request_id``: the parent id itself, which Governance stores as its own
  indexed, non-unique field.

Joins use ``parent_request_id`` and nothing else. The call id is never parsed: no
code here splits it, so the separator is a readability aid, not part of any
contract Core relies on. It is still defined once, here. The two Core changes that
add the admission (PR #1481 uses ``.``, PR #1618 uses ``:``) must both call
:func:`call_id` instead of building the string themselves.

``:`` is the separator because a Core request id can contain ``.``, ``_`` and
``-`` (``core.request_id``) but never ``:``, so what follows the last ``:`` is
always the suffix, even for a person reading a log line.
"""

import re
import uuid
from dataclasses import dataclass

from core.request_id import is_valid_request_id

SEPARATOR = ":"
# What AI Governance accepts as a request id (contract 1.0, SPEED-1355).
GOVERNANCE_REQUEST_ID = re.compile(r"^[A-Za-z0-9._:-]{8,128}$")
SUFFIX_LENGTH = 12
MINTED_PREFIX = "core-"
ATTEMPT_PREFIX = "attempt-"
MIN_PARENT_LENGTH = 8


@dataclass(frozen=True)
class ParentRequestId:
    value: str
    # True when no usable id arrived and Core made this one up; such a call can only be joined by
    # this id, never to an id the MCP server logged.
    minted: bool
    # Why a usable id did not arrive: "absent" or "malformed"; None when it did.
    reason: str | None = None


def mint() -> str:
    return f"{MINTED_PREFIX}{uuid.uuid4().hex}"


def new_attempt_id() -> str:
    """One id per HTTP attempt, always minted by Core and never taken from a header.

    The parent id can be shared by several Core requests of one tool call, and Core's own
    request id equals it when the MCP server sent a usable one, so neither tells two requests
    of one parent apart. Both audit rows of a request carry this id (``attempt_id``), and the
    ledger check pairs an outcome with its attempt on it.
    """
    return f"{ATTEMPT_PREFIX}{uuid.uuid4().hex}"


def parent_request_id(incoming: object) -> ParentRequestId:
    """The parent id of a tool call: the id the MCP server sent when it is usable, else a minted one.

    Usable means well-formed for Core (``core.request_id``) and long enough for
    Governance. Anything else, an absent header included, is replaced by one fresh
    id, so every call has a parent id that joins at least Core's own records.
    """
    if incoming is None or incoming == "":
        return ParentRequestId(mint(), True, "absent")
    if is_valid_request_id(incoming) and len(incoming) >= MIN_PARENT_LENGTH:
        return ParentRequestId(incoming, False)
    return ParentRequestId(mint(), True, "malformed")


def call_id(parent: str) -> str:
    """The id Core gives one admitted request at AI Governance: the parent id and a fresh suffix.

    Governance records each admitted request once, so two Core requests of one tool
    call need distinct ids. Never parse the result; use ``parent_request_id``.
    """
    candidate = f"{parent}{SEPARATOR}{uuid.uuid4().hex[:SUFFIX_LENGTH]}"
    if not GOVERNANCE_REQUEST_ID.fullmatch(candidate):
        raise ValueError("the parent request id does not fit a Governance call id")
    return candidate
