"""Masking of sensitive columns in a sample of a product's data.

Shared by the product preview and the team-review preview of a dataspace
publication, so a reviewer never sees a value the product's own preview hides.
"""

SENSITIVE_TAGS = ("pii", "sensitive", "confidential")

SENSITIVE_COLUMN_PATTERNS = (
    "name",
    "email",
    "phone",
    "ssn",
    "address",
    "dob",
    "birth",
    "national",
    "passport",
)


def mask_sensitive_dataframe(df, data_product):
    """Returns (masked_df_copy, mask_applied_bool). Masking replaces any
    column whose name matches a sensitive pattern with a fixed '****',
    for products tagged pii/sensitive/confidential."""
    mask_sensitive = False
    try:
        tag_names = list(data_product.tags.values_list("name", flat=True))
        mask_sensitive = any(t.lower() in SENSITIVE_TAGS for t in tag_names)
    except Exception:
        mask_sensitive = False

    masked_df = df.copy()
    if mask_sensitive:
        for col in masked_df.columns:
            if any(pat in str(col).lower() for pat in SENSITIVE_COLUMN_PATTERNS):
                masked_df[col] = "****"
    return masked_df, mask_sensitive
