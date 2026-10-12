"""Writer for DataHub's metadata service (GMS).

The backend emits business metadata through this module only: OpenAPI v3
aspect upserts, soft deletes, and the GraphQL calls that have no OpenAPI
form. Credentials, token minting and the retry after a rejected credential
come from the lineage client; nothing is added to them. The marker custom
property sits on the property aspects that carry ``customProperties``
(``dataProductProperties``, ``datasetProperties``, ``domainProperties``,
``corpUserInfo``, ``assertionInfo`` and ``dataContractStatus``), not on every
aspect. The reconcile uses it to recognise the datasets, contracts,
assertions and domains the backend owns and tell them from the ones ingestion,
the Airflow plugin or a steward owns.
"""

import logging
from typing import Dict, List, NamedTuple, Optional
from urllib.parse import quote

from data_lineage.datahub_client import DataHubAuthError, DataHubClient, DataHubError, DataHubUnavailable

logger = logging.getLogger("datahub")

# Custom property stamped on the property aspects the backend writes (ADR 2026-10-06).
EMITTER_MARKER_KEY = "speedymesh.emitter"
EMITTER_MARKER_VALUE = "backend"


def with_marker(custom_properties: Optional[dict] = None) -> dict:
    """The given custom properties plus the emitter marker."""
    merged = dict(custom_properties or {})
    merged[EMITTER_MARKER_KEY] = EMITTER_MARKER_VALUE
    return merged


# Answers that mean "try again", never "this entity is wrong": a request
# timeout, a too-early, a throttle, and every server-side failure.
TRANSIENT_STATUSES = frozenset({408, 425, 429})


class GmsRejected(DataHubError):
    """GMS refused one entity with a validation answer (400, 404, 409, 422 and the like): its body, not the connection."""


class Write(NamedTuple):
    """One write GMS accepted."""

    entity_type: str
    urn: str
    removed: bool


class GmsWriter(DataHubClient):
    """Upserts and deletes on GMS, synchronous, one entity per call.

    ``written`` records every write GMS accepted, in order: what a run may
    truthfully count, whatever the emitter around it did next.
    """

    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self.written: List[Write] = []

    def upsert_aspects(self, entity_type: str, urn: str, aspects: Dict[str, dict]) -> None:
        """Write the given aspects of one entity (POST /openapi/v3/entity/<type>)."""
        if not aspects:
            raise ValueError("no aspects to write")
        body = [{"urn": urn, **{name: {"value": value} for name, value in aspects.items()}}]
        resp = self._send(
            "POST",
            f"{self.gms_root}/openapi/v3/entity/{entity_type}",
            params={"async": "false"},
            json=body,
        )
        self._check(resp, f"upsert {entity_type} {urn}")
        self.written.append(Write(entity_type, urn, bool((aspects.get("status") or {}).get("removed"))))

    def soft_delete(self, entity_type: str, urn: str) -> None:
        """Mark one entity removed; it leaves search and the UI, nothing is erased."""
        self.upsert_aspects(entity_type, urn, {"status": {"removed": True}})

    def delete_aspect(self, entity_type: str, urn: str, aspect: str) -> None:
        """Remove one aspect of one entity (DELETE /openapi/v3/entity/<type>/<urn>/<aspect>).

        An upsert only writes the aspects it is given, so an aspect that no
        longer applies has to be removed by name. An aspect GMS does not have
        (404) is already in the wanted state.
        """
        resp = self._send("DELETE", f"{self.gms_root}/openapi/v3/entity/{entity_type}/{quote(urn, safe='')}/{aspect}")
        if resp.status_code == 404:
            return
        self._check(resp, f"delete {aspect} of {entity_type} {urn}")

    def list_entities_page(
        self,
        entity_type: str,
        *,
        aspects: List[str],
        count: int,
        scroll_id: Optional[str] = None,
    ) -> dict:
        """Read one OpenAPI v3 entity-list page with the requested aspects."""
        params = {"aspects": aspects, "count": count}
        if scroll_id is not None:
            params["scrollId"] = scroll_id
        resp = self._send(
            "GET",
            f"{self.gms_root}/openapi/v3/entity/{entity_type.lower()}",
            params=params,
        )
        self._check(resp, f"list {entity_type}")
        try:
            payload = resp.json()
        except ValueError as exc:
            raise DataHubUnavailable(f"Invalid JSON from GMS while listing {entity_type}") from exc
        if not isinstance(payload, dict):
            raise DataHubUnavailable(f"GMS answered the {entity_type} listing with something other than an object")
        return payload

    def graphql(self, query: str, variables: Optional[dict] = None) -> dict:
        """Run one GraphQL operation and return its data, or raise."""
        resp = self._send("POST", self.graphql_url, json={"query": query, "variables": variables or {}})
        self._check(resp, "graphql")
        try:
            payload = resp.json()
        except ValueError as exc:
            raise DataHubUnavailable("Invalid JSON from GMS for a GraphQL call") from exc
        if not isinstance(payload, dict):
            raise DataHubUnavailable("GMS answered a GraphQL call with something other than an object")
        if payload.get("errors"):
            raise DataHubUnavailable(f"GMS GraphQL errors: {payload['errors']}")
        return payload.get("data") or {}

    @staticmethod
    def _check(resp, what: str) -> None:
        if resp.status_code in (401, 403):
            raise DataHubAuthError(f"GMS rejected credentials ({resp.status_code}) on {what}")
        if resp.status_code >= 500 or resp.status_code in TRANSIENT_STATUSES:
            raise DataHubUnavailable(f"GMS {resp.status_code} on {what}")
        if resp.status_code >= 400:
            raise GmsRejected(f"GMS {resp.status_code} on {what}")
