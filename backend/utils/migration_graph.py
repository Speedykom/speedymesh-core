"""Graph-aware helpers for the local migration authoring tool (SPEED-803).

The migration manager used to pick the lexicographically last migration
filename as the parent of a generated migration. On a branched graph that
attaches the new migration to an arbitrary branch, and the mistake only
surfaces later as a merge conflict or, worse, as a migration applied against
the wrong history. These helpers resolve the parent through Django's real
migration graph instead, and refuse to guess when the graph is ambiguous.

Kept free of side effects and of any dependency on a database connection so
the logic runs independently of the backend container.
"""

import re

MIGRATION_STEM_RE = re.compile(r"^(\d{4})_")


class MigrationGraphError(Exception):
    """Base class so callers can catch every graph resolution failure at once."""


class NoMigrationsError(MigrationGraphError):
    """The app has no migrations on the graph; an initial makemigrations is needed."""

    def __init__(self, app_label):
        self.app_label = app_label
        super().__init__(f"App '{app_label}' has no migrations on the graph. Run an initial makemigrations first.")


class MultipleLeavesError(MigrationGraphError):
    """The app's migration graph has more than one leaf; generating now would
    attach the new migration to an arbitrary branch."""

    def __init__(self, app_label, leaves):
        self.app_label = app_label
        # Deterministic order keeps error messages stable.
        self.leaves = sorted(leaves)
        names = ", ".join(name for _, name in self.leaves)
        super().__init__(
            f"App '{app_label}' has {len(self.leaves)} migration leaves ({names}). "
            f"Merge them first: python manage.py makemigrations --merge {app_label}"
        )


def single_leaf(graph, app_label):
    """Return the name of the app's single leaf migration on ``graph``.

    ``graph`` is a ``django.db.migrations.graph.MigrationGraph`` (normally
    ``MigrationLoader(None).graph``). Raises :class:`NoMigrationsError` when
    the app has no nodes and :class:`MultipleLeavesError` when the graph is
    branched, so a caller can stop *before* writing any file.
    """
    leaves = graph.leaf_nodes(app_label)
    if not leaves:
        raise NoMigrationsError(app_label)
    if len(leaves) > 1:
        raise MultipleLeavesError(app_label, leaves)
    return leaves[0][1]


def next_migration_number(existing_stems):
    """The next free four-digit migration number given existing file stems.

    Numbering is cosmetic in Django (dependencies carry the truth), but a
    predictable, strictly increasing number keeps directories readable. Stems
    without a leading ``NNNN_`` prefix are ignored rather than guessed at.
    """
    numbers = []
    for stem in existing_stems:
        match = MIGRATION_STEM_RE.match(stem)
        if match:
            numbers.append(int(match.group(1)))
    return (max(numbers) + 1) if numbers else 1
