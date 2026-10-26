"""The dataspace rulebook check an organization approval passes through.

ADR 2026-09-24 §3: organization review's "approve" leads to the rulebook
check, which the connector runs against the rules the Trust Anchor defines for
every participant. The publication then goes live, or is refused by the
dataspace with a machine reason (``DataspacePublication.Status.DATASPACE_REFUSED``).

The connector's check does not exist yet. Until it does, an approval makes the
publication live directly: the stub below always passes, so the refused state
is reserved but unreachable in production (SPEED-1285).
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class RulebookOutcome:
    """The rulebook check's answer: ``passed``, or refused with a machine ``reason``."""

    passed: bool
    reason: str = ""


def check_against_rulebook(publication) -> RulebookOutcome:
    """Check an approved publication against the dataspace rulebook.

    Called by the organization decide view once the approval is recorded, in
    the same transaction, with the publication as it will go live (its rules,
    including any the organization reviewer added, and its built policy).

    The connector's rulebook check goes here. It should send the publication's
    self-description and policy to the connector and return its verdict, with
    the connector's machine reason when it refuses. A refusal never changes the
    approval decision row: a colleague's approval and a dataspace refusal stay
    distinct (ADR §3). If the real check turns out to be slow or asynchronous,
    it moves out of the decision transaction and the view gains a waiting state.
    Until then this stub always passes.
    """
    return RulebookOutcome(passed=True)
