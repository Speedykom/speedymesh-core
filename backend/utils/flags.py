TRUE_VALUES = ("1", "true", "yes")


def is_true(value) -> bool:
    """True for 1, true or yes, in any case."""
    return str(value or "").strip().lower() in TRUE_VALUES
