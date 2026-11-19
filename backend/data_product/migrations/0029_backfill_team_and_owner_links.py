from uuid import UUID

from django.db import migrations

# Frozen copy of how a product's team and owner are read from the ``team`` JSON
# (``DataProduct.team_id`` and ``DataProduct.owner_id`` when this was written).
# Published migrations must not import live runtime code, so history cannot
# change with it. ``manage.py check_data_product_links`` reports the same
# problems ahead of time.


def _uuid(value):
    try:
        return UUID(str(value))
    except (ValueError, AttributeError, TypeError):
        return None


def _stored_owner_id(stored):
    for member in stored.get("members") or []:
        if isinstance(member, dict) and member.get("role") == "owner" and member.get("id"):
            return member["id"]
    return None


def link_team_and_owner(apps, schema_editor):
    DataProduct = apps.get_model("data_product", "DataProduct")
    Team = apps.get_model("team", "Team")
    User = apps.get_model("users", "User")

    team_ids = set(Team.objects.values_list("id", flat=True))
    user_ids = set(User.objects.values_list("id", flat=True))

    links = []
    problems = []
    for product in DataProduct.objects.only("id", "name", "team").order_by("name").iterator():
        stored = product.team if isinstance(product.team, dict) else {}
        team_id = _uuid(stored.get("id"))
        owner_id = _uuid(_stored_owner_id(stored))
        if team_id is None or team_id not in team_ids:
            problems.append(f"{product.name}: team {stored.get('id')!r} is not a Team row")
        if owner_id is None or owner_id not in user_ids:
            problems.append(f"{product.name}: owner {_stored_owner_id(stored)!r} is not a User row")
        links.append((product.pk, team_id, owner_id))

    # Nothing is written, dropped or guessed unless every product resolves.
    if problems:
        raise RuntimeError(
            f"{len(problems)} data product link(s) cannot be resolved; fix them and run the migration again "
            "(see manage.py check_data_product_links):\n" + "\n".join(problems)
        )

    for pk, team_id, owner_id in links:
        DataProduct.objects.filter(pk=pk).update(team_fk_id=team_id, owner_fk_id=owner_id)


class Migration(migrations.Migration):

    dependencies = [
        ("data_product", "0028_dataproduct_team_and_owner_links"),
    ]

    operations = [
        migrations.RunPython(link_team_and_owner, migrations.RunPython.noop),
    ]
