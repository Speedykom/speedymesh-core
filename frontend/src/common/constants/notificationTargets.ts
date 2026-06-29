export const NOTIFICATION_TARGET_TYPES = {
  dataProductGovernance: 'data_product_governance',
  accessRequests: 'access_requests',
} as const;

export const DATA_PRODUCT_TAB_QUERY_VALUES = {
  governance: 'governance',
} as const;

export const DATA_PRODUCT_TAB_INDEXES = {
  general: 0,
  inputPorts: 1,
  outputPorts: 2,
  auditTrail: 3,
  governance: 4,
  accessRequestHistory: 5,
  data: 6,
  preview: 7,
} as const;

export type NotificationMetadata = Record<string, unknown> | null | undefined;

const isSupportedDataProductPath = (targetUrl: string) =>
  /^\/data-products\/[^/?#]+(\?[^#]*)?(#.*)?$/.test(targetUrl);

const isSupportedAccessRequestsPath = (targetUrl: string) =>
  targetUrl === '/access-requests';

export const getNotificationTargetHref = (
  metadata: NotificationMetadata
): string | null => {
  if (!metadata) {
    return null;
  }

  const targetUrl = metadata.target_url;
  if (
    typeof targetUrl === 'string' &&
    (isSupportedDataProductPath(targetUrl) ||
      isSupportedAccessRequestsPath(targetUrl))
  ) {
    return targetUrl;
  }

  if (
    metadata.target_type === NOTIFICATION_TARGET_TYPES.dataProductGovernance &&
    typeof metadata.data_product_id === 'string' &&
    metadata.data_product_id
  ) {
    return `/data-products/${metadata.data_product_id}?tab=${DATA_PRODUCT_TAB_QUERY_VALUES.governance}`;
  }

  if (metadata.target_type === NOTIFICATION_TARGET_TYPES.accessRequests) {
    return '/access-requests';
  }

  return null;
};
