import base64
import hashlib
import hmac
import json
import logging
import os
import re
import threading
import time
from datetime import datetime, timezone
from http.cookies import SimpleCookie
from typing import Any

import requests

from core.keycloak_impersonation import ImpersonationSubjectMismatch, get_auth_token, release_auth_token
from supersets.views import SupersetAPI
from utils.keycloak_auth import get_keycloak_admin, get_keycloak_uma

logger = logging.getLogger(__name__)


class DataLensPublishError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


# The portal-signed DataLens launch token is a bearer credential.
# Without server-side single-use bookkeeping the same token can be replayed
# within its validity window to establish a second launch session or to call
# the token-in-body speedymesh routes. Consumed nonces are recorded here keyed
# by nonce with an expiry at (or just past) the token exp, so a replayed token
# is rejected on reuse while legitimate retries before first use still work.
DATALENS_LAUNCH_NONCE_PREFIX = "datalens_launch_used:"
# A consumed nonce is kept slightly past token expiry so a token can never
# come back as unused while its signature is still valid.
DATALENS_LAUNCH_NONCE_GRACE_SECONDS = 60

# Process-local fallback when Redis is unreachable in single-process
# runs. Production deployments share state through Redis (same client the
# password-reset single-use bookkeeping uses); the in-memory map only keeps
# this module usable without a live Redis.
_datalens_launch_nonce_lock = threading.Lock()
_datalens_launch_nonce_fallback: dict[str, float] = {}


def _datalens_redis_client():
    # Diagnostic mode avoids opening a Redis socket. Standalone callers
    # must also work when Django settings cannot be imported.
    try:
        from django.conf import settings as _dj_settings

        testing = bool(getattr(_dj_settings, "TESTING", False))
    except Exception:
        testing = "pytest" in __import__("sys").modules
    if testing:
        import os as _os

        if _os.getenv("DATALENS_LAUNCH_NONCE_FORCE_REDIS") != "1":
            return None
    try:
        from hop.views import redis_client_for_hop
    except Exception:
        return None
    return redis_client_for_hop


def get_datalens_shared_redis_client():
    """The Redis client shared across workers, or None when it is not in use.

    Public accessor for callers that need cross-process state (the governed
    launch single-flight). None when the client cannot be imported, and under
    TESTING unless DATALENS_LAUNCH_NONCE_FORCE_REDIS=1.
    """
    return _datalens_redis_client()


def _datalens_launch_nonce_key(nonce: str) -> str:
    return f"{DATALENS_LAUNCH_NONCE_PREFIX}{nonce}"


def _fallback_launch_nonce_is_used(nonce: str) -> bool:
    key = _datalens_launch_nonce_key(nonce)
    with _datalens_launch_nonce_lock:
        expires_at = _datalens_launch_nonce_fallback.get(key)
        if expires_at is None:
            return False
        if expires_at <= time.time():
            _datalens_launch_nonce_fallback.pop(key, None)
            return False
        return True


def _fallback_claim_launch_nonce(nonce: str, ttl_seconds: int) -> bool:
    key = _datalens_launch_nonce_key(nonce)
    with _datalens_launch_nonce_lock:
        existing = _datalens_launch_nonce_fallback.get(key)
        if existing is not None and existing > time.time():
            return False
        _datalens_launch_nonce_fallback[key] = time.time() + max(int(ttl_seconds), 1)
        return True


def datalens_launch_nonce_is_used(nonce: str) -> bool:
    """Return True when a launch nonce has already been consumed."""
    nonce = str(nonce or "").strip()
    if not nonce:
        return False
    client = _datalens_redis_client()
    if client is None:
        return _fallback_launch_nonce_is_used(nonce)
    try:
        return bool(client.exists(_datalens_launch_nonce_key(nonce)))
    except Exception:
        # Callers decide fail-open vs fail-closed: the pre-flight probe
        # (consume=False) ignores the check on Redis errors, while the claim
        # path (consume=True) refuses the session. Never raise out of a
        # helper — the verify function maps outcomes to token error codes.
        logger.exception("Redis unavailable; could not check DataLens launch nonce reuse")
        return False


def consume_datalens_launch_nonce(nonce: str, exp: int) -> bool:
    """Atomically claim a launch nonce; False means it was already consumed.

    Uses SET NX so concurrent consumers race for the single claim and only
    the winner may establish the session. The key expires at (or just past)
    the token exp so Redis does not grow without bound.
    """
    nonce = str(nonce or "").strip()
    if not nonce:
        return False
    try:
        exp_int = int(exp or 0)
    except (TypeError, ValueError):
        return False
    ttl = int(exp_int - time.time() + DATALENS_LAUNCH_NONCE_GRACE_SECONDS)
    if ttl <= 0:
        return False
    client = _datalens_redis_client()
    if client is None:
        return _fallback_claim_launch_nonce(nonce, ttl)
    try:
        return bool(client.set(_datalens_launch_nonce_key(nonce), "1", nx=True, ex=max(ttl, 1)))
    except Exception:
        logger.exception("Redis unavailable; refusing to consume DataLens launch nonce")
        return False


def clear_datalens_launch_nonce_for_tests() -> None:
    with _datalens_launch_nonce_lock:
        _datalens_launch_nonce_fallback.clear()


SUPPORTED_CHART_TYPES = {
    "Bar Chart",
    "Grouped Bar Chart",
    "Stacked Bar Chart",
    "Line Chart",
    "Dotted Line Chart",
    "Scatter Plot",
    "Pie Chart",
    "Table",
}

_AGGREGATES = {
    "count": "COUNT",
    "sum": "SUM",
    "average": "AVG",
    "avg": "AVG",
    "mean": "AVG",
    "min": "MIN",
    "minimum": "MIN",
    "max": "MAX",
    "maximum": "MAX",
    "count_distinct": "COUNT_DISTINCT",
    "count distinct": "COUNT_DISTINCT",
    "distinct_count": "COUNT_DISTINCT",
}


def _b64url_decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode((value + padding).encode("ascii"))


def verify_datalens_publish_token(token: str, secret: str, data_product_id: str) -> dict[str, Any]:
    """Verify a portal-signed DataLens publish token.

    Deliberately *not* single-use, and deliberately not routed through
    ``verify_datalens_launch_token``: one launch session may publish several
    charts, so this never claims (or even looks at) the launch nonce store.
    Purpose binding keeps the two apart — a launch token is refused here with
    ``INVALID_DATALENS_TOKEN``, and a publish token is refused there.
    """
    if not isinstance(token, str) or not token.strip():
        raise DataLensPublishError("MISSING_DATALENS_TOKEN", "Missing DataLens publish token.", 401)
    token = token.strip()
    if "." not in token:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Malformed DataLens publish token.", 401)
    if not secret:
        raise DataLensPublishError("DATALENS_SECRET_MISSING", "DataLens session secret is not configured.", 500)

    payload_part, signature_part = token.split(".", 1)
    try:
        expected = hmac.new(secret.encode("utf-8"), payload_part.encode("ascii"), hashlib.sha256).digest()
        actual = _b64url_decode(signature_part)
    except Exception as exc:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Invalid DataLens publish token signature.", 401) from exc
    if not hmac.compare_digest(expected, actual):
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Invalid DataLens publish token.", 401)

    try:
        payload = json.loads(_b64url_decode(payload_part).decode("utf-8"))
    except Exception as exc:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Invalid DataLens publish token payload.", 401) from exc

    if payload.get("purpose") != "superset_publish":
        raise DataLensPublishError(
            "INVALID_DATALENS_TOKEN", "DataLens token is not valid for Superset publishing.", 401
        )
    if str(payload.get("data_product_id") or "") != str(data_product_id):
        raise DataLensPublishError(
            "DATALENS_CONTEXT_MISMATCH", "DataLens context does not match this data product.", 403
        )
    try:
        exp = int(payload.get("exp") or 0)
    except (TypeError, ValueError) as exc:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Malformed expiration claim in token.", 401) from exc
    if exp <= int(time.time()):
        raise DataLensPublishError("DATALENS_TOKEN_EXPIRED", "DataLens publish token has expired.", 401)

    user_data = payload.get("user")
    user_id_from_user = user_data.get("id") if isinstance(user_data, dict) else ""
    user_id = str(payload.get("user_id") or user_id_from_user or "").strip()
    if not user_id:
        raise DataLensPublishError("DATALENS_USER_MISSING", "DataLens publish token is missing user identity.", 401)

    payload["user_id"] = user_id
    return payload


DATALENS_LAUNCH_PURPOSE = "datalens_launch"


def verify_datalens_launch_token(
    token: str,
    secret: str,
    data_product_id: str,
    *,
    consume: bool = True,
) -> dict[str, Any]:
    """Verify a portal-signed DataLens launch token, enforcing single use.

    The launch token is a bearer credential: whoever holds it within its validity window could otherwise replay it to establish a second launch session. The payload carries a nonce; the first consumer claims it in the server-side nonce store (Redis, ``SET NX``) and any later presentation of the same token is rejected with ``DATALENS_TOKEN_REPLAYED``.

    With ``consume=False`` the token is validated (signature, expiry, product binding, nonce presence and freshness) without claiming the nonce — useful for pre-flight checks. Session establishment must always use
    ``consume=True`` (the default).
    """
    if not isinstance(token, str) or not token.strip():
        raise DataLensPublishError("MISSING_DATALENS_TOKEN", "Missing DataLens launch token.", 401)
    token = token.strip()
    if "." not in token:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Malformed DataLens launch token.", 401)
    if not secret:
        raise DataLensPublishError("DATALENS_SECRET_MISSING", "DataLens session secret is not configured.", 500)

    payload_part, signature_part = token.split(".", 1)
    try:
        expected = hmac.new(secret.encode("utf-8"), payload_part.encode("ascii"), hashlib.sha256).digest()
        actual = _b64url_decode(signature_part)
    except Exception as exc:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Invalid DataLens launch token signature.", 401) from exc
    if not hmac.compare_digest(expected, actual):
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Invalid DataLens launch token.", 401)

    try:
        payload = json.loads(_b64url_decode(payload_part).decode("utf-8"))
    except Exception as exc:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Invalid DataLens launch token payload.", 401) from exc

    purpose = payload.get("purpose")
    # Tokens issued before SPEED-1010 carry no purpose; they are launch tokens
    # by construction (the only token this backend signs). A publish-purpose
    # token must never be accepted here so the two uses cannot be confused.
    if purpose is not None and purpose != DATALENS_LAUNCH_PURPOSE:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "DataLens token is not valid for launch.", 401)
    if str(payload.get("data_product_id") or "") != str(data_product_id):
        raise DataLensPublishError(
            "DATALENS_CONTEXT_MISMATCH", "DataLens context does not match this data product.", 403
        )
    try:
        exp = int(payload.get("exp") or 0)
    except (TypeError, ValueError) as exc:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "Malformed expiration claim in token.", 401) from exc
    if exp <= int(time.time()):
        raise DataLensPublishError("DATALENS_TOKEN_EXPIRED", "DataLens launch token has expired.", 401)

    nonce = str(payload.get("nonce") or "").strip()
    if not nonce:
        raise DataLensPublishError("INVALID_DATALENS_TOKEN", "DataLens launch token is missing its nonce.", 401)

    user_data = payload.get("user")
    user_id_from_user = user_data.get("id") if isinstance(user_data, dict) else ""
    user_id = str(payload.get("user_id") or user_id_from_user or "").strip()
    if not user_id:
        raise DataLensPublishError("DATALENS_USER_MISSING", "DataLens launch token is missing user identity.", 401)
    payload["user_id"] = user_id

    if not consume:
        if datalens_launch_nonce_is_used(nonce):
            raise DataLensPublishError(
                "DATALENS_TOKEN_REPLAYED", "This DataLens launch token has already been used.", 401
            )
        return payload

    if not consume_datalens_launch_nonce(nonce, exp):
        raise DataLensPublishError("DATALENS_TOKEN_REPLAYED", "This DataLens launch token has already been used.", 401)
    return payload


def datalens_superset_requested_subject(payload: dict[str, Any]) -> str:
    user_data = payload.get("user")
    username_from_user = user_data.get("username") if isinstance(user_data, dict) else ""
    subject = str(payload.get("username") or username_from_user or "").strip()
    if not subject:
        raise DataLensPublishError(
            "DATALENS_USER_MISSING",
            "DataLens publish token is missing the username required for Superset publishing.",
            401,
        )
    return subject


def datalens_user_has_consume_access(user_id: str, data_product: Any) -> bool:
    data_product_id = str(getattr(data_product, "id", ""))
    try:
        if str(getattr(data_product, "owner_id", "")) == str(user_id):
            return True
    except Exception:
        pass

    keycloak_admin = get_keycloak_admin()
    user = keycloak_admin.get_user(user_id)
    if _attributes_include_data_product(user.get("attributes") or {}, data_product_id):
        return True

    user_groups = keycloak_admin.get_user_groups(user_id) or []
    user_group_ids = {str(group.get("id")) for group in user_groups if group.get("id")}

    try:
        resource_attrs = (get_keycloak_uma().resource_set_read(data_product_id) or {}).get("attributes") or {}
    except Exception:
        resource_attrs = {}

    if str(user_id) in _attribute_values(resource_attrs, "creator"):
        return True
    if str(user_id) in _attribute_values(resource_attrs, "user_consumers"):
        return True

    team_consumers = set(_attribute_values(resource_attrs, "team_consumers"))
    if team_consumers.intersection(user_group_ids):
        return True

    resource_team_ids = set(_attribute_values(resource_attrs, "team_id"))
    access_types = {value.replace("-", "_") for value in _attribute_values(resource_attrs, "access_type")}
    if access_types.intersection({"public", "teamonly", "team_only"}) and resource_team_ids.intersection(
        user_group_ids
    ):
        return True

    for group in user_groups:
        group_attrs = group.get("attributes") or {}
        if not group_attrs and group.get("id"):
            try:
                group_attrs = (keycloak_admin.get_group(group["id"]) or {}).get("attributes") or {}
            except Exception:
                group_attrs = {}
        if _attributes_include_data_product(group_attrs, data_product_id):
            return True

    return False


def _attribute_values(attributes: dict[str, Any], key: str) -> list[str]:
    values = attributes.get(key) or []
    if isinstance(values, str):
        values = [values]
    return [str(value) for value in values if value is not None]


def _attributes_include_data_product(attributes: dict[str, Any], data_product_id: str) -> bool:
    return str(data_product_id) in set(_attribute_values(attributes, "consumed_data_products"))


def normalize_chart_request(raw: dict[str, Any]) -> dict[str, Any]:
    chart_type = raw.get("chart_type") or raw.get("chartType")
    if chart_type not in SUPPORTED_CHART_TYPES:
        raise DataLensPublishError(
            "UNSUPPORTED_CHART_TYPE",
            f"{chart_type or 'This chart'} cannot be published to Superset yet.",
            422,
        )

    encodings = raw.get("encodings") or raw.get("encoding_map") or raw.get("encodingMap") or {}
    fields = raw.get("fields") or []
    field_lookup = {field.get("id"): field for field in fields if isinstance(field, dict) and field.get("id")}
    field_lookup_by_name = {
        field.get("name"): field for field in fields if isinstance(field, dict) and field.get("name")
    }

    resolved_encodings = {}
    for channel, encoding in encodings.items():
        if not isinstance(encoding, dict):
            continue
        field_name = encoding.get("field") or encoding.get("fieldName")
        field_id = encoding.get("fieldID") or encoding.get("field_id")
        field_meta = field_lookup.get(field_id) or field_lookup_by_name.get(field_name) or {}
        if not field_name and field_id in field_lookup:
            field_name = field_lookup[field_id].get("name")
        resolved_encodings[channel] = {
            **encoding,
            "field": field_name,
            "type": encoding.get("type") or field_meta.get("type"),
            "semantic_type": encoding.get("semantic_type") or field_meta.get("semantic_type"),
        }

    columns = raw.get("columns") or [
        field.get("name") for field in fields if isinstance(field, dict) and field.get("name")
    ]
    return {
        "chart_id": raw.get("chart_id") or raw.get("chartId"),
        "chart_name": raw.get("chart_name") or raw.get("chartName"),
        "chart_type": chart_type,
        "encodings": resolved_encodings,
        "columns": [column for column in columns if column],
        "fields": fields,
    }


def build_superset_chart_payload(
    *,
    chart_request: dict[str, Any],
    dataset_id: int,
    dataset_name: str,
    data_product_name: str,
    dataset: dict[str, Any] | None = None,
) -> dict[str, Any]:
    chart = _align_chart_with_dataset(normalize_chart_request(chart_request), dataset or {})
    chart_type = chart["chart_type"]
    datasource = f"{dataset_id}__table"
    slice_name = chart["chart_name"] or _default_chart_name(data_product_name, chart_type)

    if chart_type == "Table":
        form_data = _build_table_form_data(chart, datasource)
        viz_type = "table"
    elif chart_type == "Pie Chart":
        form_data = _build_pie_form_data(chart, datasource)
        viz_type = "pie"
    elif chart_type in {"Bar Chart", "Grouped Bar Chart", "Stacked Bar Chart"}:
        form_data = _build_xy_form_data(chart, datasource, "echarts_timeseries_bar")
        form_data["orientation"] = "vertical"
        if chart_type == "Stacked Bar Chart":
            form_data["stack"] = "Stack"
        viz_type = "echarts_timeseries_bar"
    elif chart_type in {"Line Chart", "Dotted Line Chart"}:
        form_data = _build_xy_form_data(chart, datasource, "echarts_timeseries_line")
        form_data["seriesType"] = "line"
        if chart_type == "Dotted Line Chart":
            form_data["lineStyle"] = "dashed"
        viz_type = "echarts_timeseries_line"
    elif chart_type == "Scatter Plot":
        form_data = _build_xy_form_data(chart, datasource, "echarts_timeseries_scatter", default_aggregate="AVG")
        form_data["markerSize"] = 6
        viz_type = "echarts_timeseries_scatter"
    else:
        raise DataLensPublishError("UNSUPPORTED_CHART_TYPE", f"{chart_type} cannot be published yet.", 422)

    params = json.dumps(form_data, separators=(",", ":"))
    return {
        "slice_name": slice_name,
        "viz_type": viz_type,
        "datasource_id": int(dataset_id),
        "datasource_type": "table",
        "datasource_name": dataset_name,
        "params": params,
        "query_context": json.dumps(build_query_context(form_data, viz_type, dataset_id), separators=(",", ":")),
        "query_context_generation": True,
    }


_TIMESERIES_VIZ_TYPES = ("echarts_timeseries_line", "echarts_timeseries_bar", "echarts_timeseries_scatter")


def build_query_context(form_data: dict[str, Any], viz_type: str, dataset_id: int) -> dict[str, Any]:
    """The query_context Explore would have saved with this chart.

    An embedded (guest token) viewer may only run the query saved with a chart:
    Superset compares the request's metrics, columns and orderby with the
    stored params and query_context (superset/security/manager.py,
    query_context_modified) and answers "Guest user cannot modify chart
    payload" otherwise. The chart API stores params only, so a chart created
    here without a query_context never renders in the portal (SPEED-1036).
    Shapes match what the browser sends for Superset 6.1.0.
    """
    if viz_type == "big_number_total":
        query = {"metrics": [form_data["metric"]], "columns": []}
    elif viz_type == "pie":
        metric = form_data["metric"]
        query = {
            "metrics": [metric],
            "columns": list(form_data.get("groupby") or []),
            "orderby": [[metric, False]] if form_data.get("sort_by_metric") else [],
        }
    elif viz_type == "table" and form_data.get("query_mode") == "raw":
        query = {"columns": list(form_data.get("all_columns") or []), "orderby": []}
    elif viz_type in _TIMESERIES_VIZ_TYPES:
        # the x axis travels as a BASE_AXIS column object, not as a plain name
        x_axis = {
            "columnType": "BASE_AXIS",
            "expressionType": "SQL",
            "isColumnReference": True,
            "label": form_data["x_axis"],
            "sqlExpression": form_data["x_axis"],
            "timeGrain": form_data.get("time_grain_sqla"),
        }
        metrics = list(form_data["metrics"])
        query = {
            "metrics": metrics,
            "columns": [x_axis, *(form_data.get("groupby") or [])],
            "orderby": [[metric, not form_data.get("order_desc", True)] for metric in metrics],
        }
    else:
        raise ValueError(f"no query context for viz_type {viz_type!r}")
    query.update({"filters": [], "extras": {}, "row_limit": form_data.get("row_limit")})
    return {
        "datasource": {"id": int(dataset_id), "type": "table"},
        "force": False,
        "queries": [query],
        "form_data": form_data,
        "result_format": "json",
        "result_type": "full",
    }


def _default_chart_name(data_product_name: str, chart_type: str) -> str:
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    return f"Data Lens - {data_product_name} - {chart_type} - {timestamp}"


def _build_common_form_data(datasource: str, viz_type: str) -> dict[str, Any]:
    return {
        "datasource": datasource,
        "viz_type": viz_type,
        "adhoc_filters": [],
        "extra_form_data": {},
        "dashboards": [],
        "row_limit": 10000,
        "result_format": "json",
        "result_type": "full",
    }


def _build_xy_form_data(
    chart: dict[str, Any],
    datasource: str,
    viz_type: str,
    default_aggregate: str = "SUM",
) -> dict[str, Any]:
    encodings = chart["encodings"]
    x_field = _required_field(encodings, "x")
    y_encoding = _required_encoding(encodings, "y")
    metric = _metric_from_encoding(y_encoding, default_aggregate)
    groupby = []
    color_field = _field_from_encoding(encodings.get("color") or {})
    if color_field and color_field != x_field:
        groupby.append(color_field)

    form_data = _build_common_form_data(datasource, viz_type)
    form_data.update(
        {
            "x_axis": x_field,
            "time_grain_sqla": None,
            "x_axis_sort_asc": True,
            "x_axis_sort_series": "name",
            "x_axis_sort_series_ascending": True,
            "metrics": [metric],
            "groupby": groupby,
            "order_desc": True,
            "truncate_metric": True,
            "show_empty_columns": True,
            "comparison_type": "values",
            "annotation_layers": [],
            "forecastPeriods": 10,
            "forecastInterval": 0.8,
            "color_scheme": "supersetColors",
            "time_shift_color": True,
            "show_legend": True,
            "legendType": "scroll",
            "legendOrientation": "top",
            "x_axis_time_format": "smart_date",
            "rich_tooltip": True,
            "showTooltipTotal": True,
            "tooltipTimeFormat": "smart_date",
            "y_axis_format": "SMART_NUMBER",
            "truncateXAxis": True,
            "y_axis_bounds": [None, None],
        }
    )
    return form_data


def _build_pie_form_data(chart: dict[str, Any], datasource: str) -> dict[str, Any]:
    encodings = chart["encodings"]
    color_field = _field_from_encoding(encodings.get("color") or {}) or _field_from_encoding(encodings.get("x") or {})
    size_encoding = encodings.get("size") or encodings.get("y") or {}
    if not color_field:
        raise DataLensPublishError("INVALID_CHART_ENCODING", "Pie charts require a category field.", 422)
    if not _field_from_encoding(size_encoding):
        raise DataLensPublishError("INVALID_CHART_ENCODING", "Pie charts require a numeric size field.", 422)

    form_data = _build_common_form_data(datasource, "pie")
    form_data.update(
        {
            "groupby": [color_field],
            "metric": _metric_from_encoding(size_encoding, "SUM"),
            "sort_by_metric": True,
            "row_limit": 100,
            "color_scheme": "supersetColors",
            "show_labels_threshold": 5,
            "threshold_for_other": 0,
            "roseType": None,
            "label_type": "key",
            "label_template": None,
            "number_format": "SMART_NUMBER",
            "date_format": "smart_date",
            "show_labels": True,
            "labels_outside": True,
            "label_line": False,
            "show_total": False,
            "outerRadius": 70,
            "donut": False,
            "innerRadius": 30,
        }
    )
    return form_data


def _build_table_form_data(chart: dict[str, Any], datasource: str) -> dict[str, Any]:
    columns = chart.get("columns") or []
    if not columns:
        raise DataLensPublishError("INVALID_CHART_ENCODING", "Table charts require at least one column.", 422)

    form_data = _build_common_form_data(datasource, "table")
    form_data.update(
        {
            "query_mode": "raw",
            "all_columns": columns,
            "percent_metrics": [],
            "order_by_cols": [],
            "server_page_length": 10,
            "server_pagination": False,
            "include_search": True,
            "show_cell_bars": True,
            "table_timestamp_format": "smart_date",
            "page_length": 0,
        }
    )
    return form_data


def _align_chart_with_dataset(chart: dict[str, Any], dataset: dict[str, Any]) -> dict[str, Any]:
    column_names = _dataset_column_names(dataset)
    if not column_names:
        return chart

    main_dttm_col = _dataset_main_dttm_col(dataset, column_names)
    encodings = {}
    for channel, encoding in chart["encodings"].items():
        if not isinstance(encoding, dict):
            encodings[channel] = encoding
            continue
        field = _field_from_encoding(encoding)
        if not field:
            encodings[channel] = encoding
            continue
        encodings[channel] = {
            **encoding,
            "field": _resolve_dataset_field(field, encoding, column_names, main_dttm_col),
        }

    columns = []
    field_meta = {field.get("name"): field for field in chart.get("fields") or [] if isinstance(field, dict)}
    for column in chart.get("columns") or []:
        columns.append(
            _resolve_dataset_field(column, field_meta.get(column) or {"field": column}, column_names, main_dttm_col)
        )

    return {
        **chart,
        "encodings": encodings,
        "columns": columns,
    }


def _dataset_column_names(dataset: dict[str, Any]) -> dict[str, str]:
    columns = dataset.get("columns") or []
    names = {}
    for column in columns:
        if not isinstance(column, dict):
            continue
        name = str(column.get("column_name") or "").strip()
        if name:
            names[name] = name
            names[name.lower()] = name
    return names


def _dataset_main_dttm_col(dataset: dict[str, Any], column_names: dict[str, str]) -> str:
    main_dttm_col = str(dataset.get("main_dttm_col") or "").strip()
    if main_dttm_col and main_dttm_col in column_names:
        return column_names[main_dttm_col]

    for column in dataset.get("columns") or []:
        if isinstance(column, dict) and column.get("is_dttm"):
            name = str(column.get("column_name") or "").strip()
            if name:
                return name

    return ""


def _resolve_dataset_field(
    field: str,
    encoding: dict[str, Any],
    column_names: dict[str, str],
    main_dttm_col: str,
) -> str:
    if field in column_names:
        return column_names[field]
    if field.lower() in column_names:
        return column_names[field.lower()]
    if main_dttm_col and _is_temporal_field(field, encoding):
        return main_dttm_col

    raise DataLensPublishError(
        "SUPERSET_FIELD_NOT_FOUND",
        f"Superset dataset does not contain the field '{field}'.",
        422,
    )


def _is_temporal_field(field: str, encoding: dict[str, Any]) -> bool:
    values = [
        field,
        encoding.get("dtype"),
        encoding.get("type"),
        encoding.get("semantic_type"),
        encoding.get("data_type"),
    ]
    normalized = " ".join(str(value or "").lower() for value in values)
    return "date" in normalized or "time" in normalized or "temporal" in normalized


def _required_encoding(encodings: dict[str, Any], channel: str) -> dict[str, Any]:
    encoding = encodings.get(channel) or {}
    if not _field_from_encoding(encoding):
        raise DataLensPublishError(
            "INVALID_CHART_ENCODING",
            f"Chart cannot be published because the {channel}-axis field is missing.",
            422,
        )
    return encoding


def _required_field(encodings: dict[str, Any], channel: str) -> str:
    return _field_from_encoding(_required_encoding(encodings, channel))


def _field_from_encoding(encoding: dict[str, Any]) -> str:
    return str(encoding.get("field") or "").strip()


def _metric_from_encoding(encoding: dict[str, Any], default_aggregate: str) -> dict[str, Any]:
    field = _field_from_encoding(encoding)
    raw_aggregate = str(encoding.get("aggregate") or default_aggregate).strip()
    aggregate = _AGGREGATES.get(raw_aggregate.lower())
    if not aggregate:
        raise DataLensPublishError(
            "UNSUPPORTED_AGGREGATE",
            f"{raw_aggregate or 'This aggregate'} cannot be published to Superset yet.",
            422,
        )
    label = f"{aggregate}({field})"
    option_name = "metric_" + re.sub(r"[^A-Za-z0-9_]+", "_", label).strip("_").lower()
    return {
        "expressionType": "SIMPLE",
        "column": {"column_name": field},
        "aggregate": aggregate,
        "label": label,
        "hasCustomLabel": False,
        "optionName": option_name,
        "sqlExpression": None,
    }


class SupersetChartClient:
    def __init__(self, base_url: str, public_url: str | None = None, api: SupersetAPI | None = None):
        self.base_url = _normalize_superset_api_base(base_url)
        self.public_url = (public_url or "").rstrip("/")
        self.api = api or SupersetAPI()

    def find_dataset_by_table_name(self, table_name: str) -> dict[str, Any]:
        if not self.base_url:
            raise DataLensPublishError("SUPERSET_NOT_CONFIGURED", "Superset API base URL is not configured.", 500)

        # ClickHouse is the only analytics engine (SPEED-611/464). On a machine
        # upgraded across the Druid removal, a dead dataset with the same table
        # name can still sit on the old "Apache Druid" connection alongside the
        # live one on "SpeedyMesh ClickHouse", so a name-only lookup is
        # ambiguous. Fetch every match with its connection and prefer the one
        # on the platform ClickHouse connection (SPEED-701).
        query = {
            "columns": ["id", "table_name", "explore_url", "database.database_name"],
            "filters": [{"col": "table_name", "opr": "eq", "value": table_name}],
            "page_size": 100,
        }
        try:
            response = requests.get(
                self._url("dataset/"),
                headers=self.api.authorize({"Content-Type": "application/json"}),
                params={"q": json.dumps(query)},
                timeout=30,
            )
        except requests.RequestException as exc:
            raise DataLensPublishError(
                "SUPERSET_DATASET_LOOKUP_FAILED", "Could not reach Superset dataset API.", 502
            ) from exc
        if response.status_code >= 400:
            raise DataLensPublishError("SUPERSET_DATASET_LOOKUP_FAILED", response.text, 502)

        body = self._decode_json_response(
            response,
            "SUPERSET_DATASET_LOOKUP_FAILED",
            "Superset did not return a valid dataset lookup response.",
        )
        if not isinstance(body, dict):
            raise DataLensPublishError(
                "SUPERSET_DATASET_LOOKUP_FAILED",
                "Superset did not return a valid dataset lookup response.",
                502,
            )
        result = body.get("result")
        if not isinstance(result, list):
            raise DataLensPublishError(
                "SUPERSET_DATASET_LOOKUP_FAILED",
                "Superset did not return a valid dataset lookup response.",
                502,
            )
        candidates = [d for d in result if isinstance(d, dict) and d.get("id")]
        if not candidates:
            raise DataLensPublishError(
                "SUPERSET_DATASET_NOT_FOUND",
                "This data product does not have a Superset dataset yet.",
                404,
            )

        if len(candidates) > 1:
            # disambiguate by the platform ClickHouse connection
            ch_conn = os.getenv("SUPERSET_SPEEDYMESH_DB_NAME", "SpeedyMesh ClickHouse").strip('"')
            on_clickhouse = [d for d in candidates if ((d.get("database") or {}).get("database_name") or "") == ch_conn]
            if len(on_clickhouse) == 1:
                candidates = on_clickhouse
            else:
                raise DataLensPublishError(
                    "SUPERSET_DATASET_AMBIGUOUS",
                    "More than one Superset dataset matches this data product.",
                    409,
                )

        dataset = candidates[0]
        details = self.get_dataset(dataset["id"])
        if dataset.get("explore_url") and not details.get("explore_url"):
            details["explore_url"] = dataset["explore_url"]
        return details

    def get_dataset(self, dataset_id: int) -> dict[str, Any]:
        try:
            response = requests.get(
                self._url(f"dataset/{dataset_id}"),
                headers=self.api.authorize({"Content-Type": "application/json"}),
                timeout=30,
            )
        except requests.RequestException as exc:
            raise DataLensPublishError(
                "SUPERSET_DATASET_LOOKUP_FAILED", "Could not reach Superset dataset API.", 502
            ) from exc
        if response.status_code >= 400:
            raise DataLensPublishError("SUPERSET_DATASET_LOOKUP_FAILED", response.text, 502)

        body = self._decode_json_response(
            response,
            "SUPERSET_DATASET_LOOKUP_FAILED",
            "Superset did not return dataset details.",
        )
        result = body.get("result") if isinstance(body, dict) and isinstance(body.get("result"), dict) else body
        if not isinstance(result, dict) or not result.get("id"):
            raise DataLensPublishError(
                "SUPERSET_DATASET_LOOKUP_FAILED", "Superset did not return dataset details.", 502
            )
        return result

    def create_chart(self, payload: dict[str, Any]) -> dict[str, Any]:
        headers = self.api.authorize({"Content-Type": "application/json"})
        csrf_token, session_cookie = self._get_csrf_token()
        if csrf_token:
            headers["X-CSRFToken"] = csrf_token
            headers["X-CSRF-TOKEN"] = csrf_token
            # the token is only valid with the session it was issued for (SPEED-982)
            if session_cookie:
                headers["Cookie"] = session_cookie
                headers["Referer"] = self.base_url

        try:
            response = requests.post(self._url("chart/"), headers=headers, json=payload, timeout=30)
        except requests.RequestException as exc:
            raise DataLensPublishError(
                "SUPERSET_CHART_CREATE_FAILED", "Could not reach Superset chart API.", 502
            ) from exc
        if response.status_code >= 400:
            raise DataLensPublishError("SUPERSET_CHART_CREATE_FAILED", response.text, 502)

        body = self._decode_json_response(
            response,
            "SUPERSET_CHART_CREATE_FAILED",
            "Superset did not return a valid chart creation response.",
        )
        result = body.get("result") if isinstance(body, dict) and isinstance(body.get("result"), dict) else body
        if not isinstance(result, dict):
            raise DataLensPublishError(
                "SUPERSET_CHART_CREATE_FAILED",
                "Superset did not return a valid chart creation response.",
                502,
            )
        chart_id = result.get("id") or body.get("id")
        if not chart_id:
            raise DataLensPublishError("SUPERSET_CHART_CREATE_FAILED", "Superset did not return a chart id.", 502)

        chart_url = result.get("slice_url") or result.get("url") or f"/explore/?slice_id={chart_id}"
        if self.public_url and chart_url.startswith("/"):
            chart_url = f"{self.public_url}{chart_url}"

        return {
            "id": chart_id,
            "url": chart_url,
            "raw": body,
        }

    def _get_csrf_token(self) -> tuple[str | None, str]:
        """Superset's CSRF token plus the session cookie it was issued with.

        SESSION_COOKIE_DOMAIN is the public domain while this client talks to
        the internal host, so requests' cookiejar discards the cookie and the
        write is refused with "The CSRF session token is missing" (SPEED-982).
        Read the raw Set-Cookie header and send it back on the write.
        """
        try:
            response = requests.get(
                self._url("security/csrf_token/"),
                headers=self.api.authorize({}),
                timeout=30,
            )
        except requests.RequestException:
            return None, ""
        if response.status_code >= 400:
            return None, ""
        try:
            body = response.json()
        except ValueError:
            return None, ""
        if not isinstance(body, dict):
            return None, ""
        return body.get("result"), self._session_cookie(response)

    @staticmethod
    def _session_cookie(response: requests.Response) -> str:
        """Cookie header rebuilt from Set-Cookie, values only: SimpleCookie
        keeps Domain/Path/Secure as attributes, so they are never echoed back."""
        raw = response.headers.get("Set-Cookie", "")
        if not raw:
            return ""
        jar = SimpleCookie()
        jar.load(raw)
        return "; ".join(f"{name}={morsel.value}" for name, morsel in jar.items())

    @staticmethod
    def _decode_json_response(response: requests.Response, code: str, message: str) -> Any:
        try:
            return response.json()
        except ValueError as exc:
            raise DataLensPublishError(code, message, 502) from exc

    def _url(self, path: str) -> str:
        return f"{self.base_url}/{path.lstrip('/')}"


class SupersetUserTokenAPI:
    def __init__(self, requested_subject: str, expected_sub: str | None = None):
        self.requested_subject = requested_subject
        self.expected_sub = expected_sub
        self._exchanged_tokens = []

    def authorize(self, headers: dict[str, str]) -> dict[str, str]:
        try:
            if self.expected_sub is None:
                token = get_auth_token(self.requested_subject)
            else:
                try:
                    token = get_auth_token(self.requested_subject, expected_sub=self.expected_sub)
                except ImpersonationSubjectMismatch as exc:
                    logger.error("The impersonation token does not represent the user the publish was authorised for")
                    raise DataLensPublishError(
                        "DATALENS_SUBJECT_MISMATCH",
                        "The access check did not represent the governed user.",
                        403,
                    ) from exc
            self._exchanged_tokens.append(token)
        except Exception:
            # Any failure after the exchange has already happened (e.g. a
            # subject mismatch) leaves the session open unless we release it.
            self._release_exchanged_tokens()
            raise
        headers["Authorization"] = f"Bearer {token['access_token']}"
        return headers

    def release(self):
        """End every impersonation session this API exchanged, even when the
        Superset call raises. Safe to call repeatedly."""
        self._release_exchanged_tokens()

    def _release_exchanged_tokens(self):
        for tokens in self._exchanged_tokens:
            release_auth_token(tokens)
        self._exchanged_tokens = []


def _normalize_superset_api_base(base_url: str) -> str:
    cleaned = (base_url or "").rstrip("/")
    if cleaned and not re.search(r"/api/v\d+$", cleaned):
        return f"{cleaned}/api/v1"
    return cleaned
