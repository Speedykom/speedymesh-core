from django.db import migrations

# Copied from mcp.client_trust as it was when this migration was written, so the migration
# keeps its meaning when that module changes.
READ_SCOPE = "mcp:read"
GRANTABLE_SCOPES = (READ_SCOPE,)


def cap_registered_clients(apps, schema_editor):
    """SPEED-1990: every client keeps no more than mcp:read, the ceiling until tools that need more exist."""
    OAuthClient = apps.get_model("mcp", "OAuthClient")
    for client in OAuthClient.objects.all():
        metadata = client.client_metadata or {}
        listed = metadata.get("scope", "").split()
        kept = [scope for scope in listed if scope in GRANTABLE_SCOPES]
        if not kept or kept != listed:
            client.client_metadata = {**metadata, "scope": " ".join(kept) or READ_SCOPE}
            client.save(update_fields=["client_metadata"])


class Migration(migrations.Migration):
    dependencies = [("mcp", "0002_agent_access_opt_in")]

    operations = [migrations.RunPython(cap_registered_clients, migrations.RunPython.noop)]
