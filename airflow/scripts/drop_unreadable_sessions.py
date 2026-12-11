#!/usr/bin/env python3
"""Drop the Airflow web sessions this Airflow can't read (run by airflow-init).

Airflow 3's FAB provider stores each web session as MessagePack
(airflow/providers/fab/www/session.py); Airflow 2 pickled them. The command
`airflow users reset-password` decodes every
row of the session table to end the admin's sessions, and a single Airflow 2
row fails it with `msgspec.DecodeError: MessagePack data is malformed`. The
first core deploy of an instance upgraded from Airflow 2 then stops at
airflow-init, with the old webserver already gone (speedymesh prod,
2026-12-01). The api-server can't read such a session either, so dropping it
only asks its user to sign in again. Rows that decode are left alone.

The decision (`unreadable`) needs only the standard library.
The `main` function brings in msgspec,
SQLAlchemy and Airflow's config from the image.
"""

import sys

# Flask-Session's table, as Airflow's FAB auth manager names it.
TABLE = "session"


def unreadable(rows, decode, errors):
    """The ids of the `(id, data)` rows whose data `decode` refuses with one
    of `errors`. An empty or missing value is unreadable too."""
    ids = []
    for row_id, data in rows:
        try:
            decode(bytes(data) if data is not None else b"")
        except errors:
            ids.append(row_id)
    return ids


def main():
    import msgspec
    from airflow.configuration import conf
    from sqlalchemy import bindparam, create_engine, inspect, text

    engine = create_engine(conf.get("database", "sql_alchemy_conn"))
    # The decoder Airflow's session interface uses (_LazySafeSerializer.loads).
    decoder = msgspec.msgpack.Decoder()
    with engine.begin() as db:
        if not inspect(db).has_table(TABLE):
            print(f"no {TABLE} table yet: no web sessions to check")
            return 0
        rows = db.execute(text(f"SELECT id, data FROM {TABLE}")).all()
        ids = unreadable(rows, decoder.decode, (msgspec.DecodeError,))
        if ids:
            db.execute(
                text(f"DELETE FROM {TABLE} WHERE id IN :ids").bindparams(bindparam("ids", expanding=True)),
                {"ids": ids},
            )
    print(f"dropped {len(ids)} of {len(rows)} web sessions this Airflow can't read")
    return 0


if __name__ == "__main__":
    sys.exit(main())
