"""What the Adapter API serves about a publication's data product.

Approval applies to a specific version of the metadata and policy (ADR
2026-09-24 §5). The policy and the publication's own fields are frozen by the
review flow; this module freezes the product side: its title, description,
version, keywords, theme and the data contracts of its output ports. The
organization approval stores ``product_metadata`` on the publication as
``approved_metadata``, and the Adapter API serves and transfers from that copy,
so a port, tag or title added to the product after approval reaches no other
organization until a new publication is reviewed (SPEED-1285 review).
"""


def _description_text(description):
    """The product description as served: its purpose or text when it is structured."""
    if isinstance(description, dict):
        return description.get("purpose", description.get("text", ""))
    return description or ""


def product_metadata(product) -> dict:
    """The product fields the Adapter API serves, as they stand now."""
    return {
        "title": product.name,
        "description": _description_text(product.description),
        "version": product.version,
        "keywords": [tag.name for tag in product.tags.all()],
        "theme": product.domain.name if product.domain_id else None,
        "data_contract_ids": [
            str(port["dataContractId"]) for port in (product.output_ports or []) if port.get("dataContractId")
        ],
    }


def served_metadata(publication) -> dict:
    """The product metadata to serve for a live publication.

    The copy taken when the organization approval made it live. A row made
    live without the decide endpoint (the admin, a seed) has none and is served
    from the product as it stands, like ``approved_at`` falls back to
    ``published_at``.
    """
    return publication.approved_metadata or product_metadata(publication.data_product)
