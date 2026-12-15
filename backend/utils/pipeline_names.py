def strip_hpl_suffix(name: str) -> str:
    """The name without its ".hpl" suffix, in any case."""
    return name[:-4] if name.lower().endswith(".hpl") else name
