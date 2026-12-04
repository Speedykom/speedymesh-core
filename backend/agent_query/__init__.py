"""Governed analytical queries on ClickHouse through Core (SPEED-1992, RFC 0012).

Public helpers other features (the dashboards of SPEED-1993) build on:

``agent_query.policy``
    ``resolve_policy(product)``: the owner's ``agentQuery`` level, the column
    policy (visible, masked, hidden) and the small-group rule of one product.
    ``suppress_small_groups``: the rule that drops groups under k rows.
``agent_query.budget``
    ``QueryBudget``: per-key daily call and row budgets.
``agent_query.quoting``
    ``quote_ch`` and ``quote_ch_column``: the one path every identifier takes.

Everything else (request model, builder, ClickHouse client, views) is internal
to the four ``data_products.*`` query tools.
"""
