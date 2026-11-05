"""Masking of sensitive columns in a sample of a product's data.

Shared by the product preview and the team-review preview of a dataspace
publication, so a reviewer never sees a value the product's own preview hides.
"""

import logging

logger = logging.getLogger(__name__)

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
    for products tagged pii/sensitive/confidential.

    If the tag lookup fails for any reason, mask_sensitive is set to True
    so that every column matching a sensitive pattern is masked — never
    return unmasked rows because a check could not run.
    """
    mask_sensitive = False
    try:
        tag_names = list(data_product.tags.values_list("name", flat=True))
        mask_sensitive = any(t.lower() in SENSITIVE_TAGS for t in tag_names)
    except Exception:
        logger.exception(
            "Failed to read product tags for sensitive data masking; product %s, masking all sensitive columns",
            data_product.id,
        )
        mask_sensitive = True

    masked_df = df.copy()
    if mask_sensitive:
        for col in masked_df.columns:
            if any(pat in str(col).lower() for pat in SENSITIVE_COLUMN_PATTERNS):
                masked_df[col] = "****"
    return masked_df, mask_sensitive
