from access_request.constants import (
    ACCESS_REQUEST_LIST_NOTIFICATION_TARGET_TYPE,
    ACCESS_REQUEST_NOTIFICATION_TARGET_TYPE,
    GOVERNANCE_TAB_QUERY_VALUE,
)


def build_access_request_notification_metadata(access_request, data_product_id=None):
    data_product_id = data_product_id or access_request.resource
    data_product_id = str(data_product_id)
    access_request_id = str(access_request.id)
    return {
        "target_type": ACCESS_REQUEST_NOTIFICATION_TARGET_TYPE,
        "data_product_id": data_product_id,
        "access_request_id": access_request_id,
        "target_url": f"/data-products/{data_product_id}?tab={GOVERNANCE_TAB_QUERY_VALUE}",
    }


def build_access_request_list_notification_metadata(access_request, data_product_id=None):
    data_product_id = data_product_id or access_request.resource
    return {
        "target_type": ACCESS_REQUEST_LIST_NOTIFICATION_TARGET_TYPE,
        "data_product_id": str(data_product_id),
        "access_request_id": str(access_request.id),
        "target_url": "/access-requests",
    }
