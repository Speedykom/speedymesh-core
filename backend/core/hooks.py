"""The metadata change hook core owns (ADR 2026-10-06, section 4).

Core announces that a business entity was created, updated or deleted;
optional modules register a handler from their ``AppConfig.ready()``. With
no handler the announcement is a no-op, so Core starts
with every optional module off. The payload is the entity kind, its id and
the action, nothing else: a handler that needs more loads the row itself.

A handler never reaches the request: it runs after the surrounding
transaction commits, on a daemon thread, the way the Keycloak resource setup
in ``data_product/tasks.py`` does, and a failure inside it is logged and
never raised.
"""

import logging
import threading
from typing import Callable, List

from django.db import connection, transaction

logger = logging.getLogger(__name__)

KINDS = frozenset({"product", "contract", "domain", "tag", "publication", "offer", "agreement", "transfer"})
ACTIONS = frozenset({"created", "updated", "deleted"})

Handler = Callable[[str, str, str], None]

_handlers: List[Handler] = []


def register(handler: Handler) -> None:
    """Add a handler; registering the same one twice keeps a single entry."""
    if handler not in _handlers:
        _handlers.append(handler)


def registered() -> tuple:
    """Return a copy of the handlers in registration order."""
    return tuple(_handlers)


def _validate(kind: str, action: str) -> None:
    # A typo must fail loudly here, in the view's own test, and not emit nothing.
    if kind not in KINDS:
        raise ValueError(f"unknown metadata kind {kind!r}")
    if action not in ACTIONS:
        raise ValueError(f"unknown metadata action {action!r}")


def metadata_changed(kind: str, id: str, action: str) -> None:
    """Call every handler with (kind, id, action); a failing handler is logged, never raised."""
    _validate(kind, action)
    for handler in registered():
        try:
            handler(kind, id, action)
        except Exception as exc:
            # Only the handler and the exception type: a message or a traceback
            # can echo the event values, and an entity id or kind is business data.
            logger.error(
                "metadata hook handler %s failed with %s", getattr(handler, "__qualname__", handler), type(exc).__name__
            )


def _dispatch_off_request(kind: str, id: str, action: str) -> None:
    try:
        metadata_changed(kind, id, action)
    finally:
        # A handler that queried the database did so on this thread's own
        # connection; give it back instead of leaving it to the collector.
        if not connection.in_atomic_block:
            connection.close()


def metadata_changed_on_commit(kind: str, id: str, action: str) -> None:
    """Announce the change once the surrounding transaction commits, off the request thread."""
    _validate(kind, action)
    if not _handlers:
        # Every optional module is off: no thread, nothing to schedule.
        return
    entity_id = str(id)
    transaction.on_commit(
        lambda: threading.Thread(target=_dispatch_off_request, args=(kind, entity_id, action), daemon=True).start()
    )
