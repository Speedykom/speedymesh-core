def is_smtp_configured(smtp: dict | None) -> bool:
    """Check required realm SMTP settings without attempting mail delivery."""
    if not isinstance(smtp, dict):
        return False

    auth = str(smtp.get("auth", "false")).lower()
    if auth not in ("true", "false"):
        return False

    required_fields = ["host", "from"]
    if auth == "true":
        required_fields.extend(["user", "password"])

    # Realm imports can retain unresolved environment placeholders.
    return all(
        isinstance(smtp.get(field), str) and smtp[field].strip() and "${" not in smtp[field]
        for field in required_fields
    )
