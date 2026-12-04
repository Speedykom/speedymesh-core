"""The assistants' read-only ClickHouse identity and its grants (SPEED-1992, RFC 0012).

Pure statement builders, no connection: the Airflow task that applies grants
from contract state runs these statements as the admin account. Nothing here is executed on import.

The identity, ``speedymesh_agent``:

* runs under the profile ``speedymesh_agent_profile`` of
  ``clickhouse/users.d/agent_query.xml`` (``readonly=1``, locked limits);
* has ``SELECT`` on the columns Core may expose of an agent-enabled table, and
  nothing else: no ``system`` tables beyond the catalogue ones ClickHouse always
  shows (and filters to what it may see), no table functions (``url``, ``file``,
  ``s3``, ``remote`` need ``READ`` grants it never gets), no writes, no
  ``GRANT OPTION``;
* is created from a SHA-256 hash, so no password text reaches a statement.

Grants survive a table that is dropped and recreated (ClickHouse keeps them, as
the ingestion does on every load), so ``sync_statements`` also revokes: a table
that lost agent access, and a column that was hidden since, are revoked on the
next run.

Columns come from user data and may hold spaces and dots, so they go through
``quote_ch_column``; names it refuses (backtick, backslash, control characters)
are never granted, which makes the column unqueryable for assistants.
"""

import hashlib
from typing import Iterable, Mapping

from speedymesh.identifiers import UnsafeIdentifierError, quote_ch, quote_ch_column

AGENT_USER = "speedymesh_agent"
AGENT_PROFILE = "speedymesh_agent_profile"


def _user(name: str = AGENT_USER) -> str:
    return quote_ch(name)


def ensure_user_statements(password: str, *, user: str = AGENT_USER) -> list[str]:
    """Create the user when missing and set (or rotate) its password and profile. Idempotent."""
    if not isinstance(password, str) or len(password) < 16:
        raise ValueError("the agent password must be at least 16 characters")
    digest = hashlib.sha256(password.encode("utf-8")).hexdigest()
    quoted = _user(user)
    identified = (
        f"IDENTIFIED WITH sha256_hash BY '{digest}' SETTINGS PROFILE '{AGENT_PROFILE}'"
    )
    return [
        f"CREATE USER IF NOT EXISTS {quoted} {identified}",
        f"ALTER USER {quoted} {identified}",
    ]


def grant_statement(
    database: str, table: str, columns: Iterable[str], *, user: str = AGENT_USER
) -> str | None:
    """``GRANT SELECT(columns) ON db.table``; None when no column may be granted.

    A column name the quoting rule refuses is left out, never repaired.
    """
    quoted = []
    for column in columns:
        try:
            quoted.append(quote_ch_column(column))
        except UnsafeIdentifierError:
            continue
    if not quoted:
        return None
    return f"GRANT SELECT({', '.join(quoted)}) ON {quote_ch(database)}.{quote_ch(table)} TO {_user(user)}"


def revoke_statement(database: str, table: str, *, user: str = AGENT_USER) -> str:
    """Revoke every ``SELECT`` of the user on the table, column grants included (verified on 25.8)."""
    return f"REVOKE SELECT ON {quote_ch(database)}.{quote_ch(table)} FROM {_user(user)}"


def sync_statements(
    database: str,
    desired: Mapping[str, Iterable[str]],
    granted_tables: Iterable[str],
    *,
    user: str = AGENT_USER,
) -> list[str]:
    """The statements that make the user's grants in ``database`` equal ``desired``.

    ``desired`` maps each agent-enabled table to the columns Core may expose;
    ``granted_tables`` are the tables the user holds any ``SELECT`` on now (from
    ``system.grants``). A desired table is revoked and granted again, so a column
    hidden since vanishes; a granted table that is not desired is only revoked.
    """
    statements: list[str] = []
    wanted = dict(desired)
    for table in sorted(set(granted_tables) | set(wanted)):
        statements.append(revoke_statement(database, table, user=user))
        if table in wanted:
            grant = grant_statement(database, table, wanted[table], user=user)
            if grant is not None:
                statements.append(grant)
    return statements
