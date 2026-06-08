export const NOTIFICATION_TARGET_TYPES = {
  dataProductGovernance: 'data_product_governance',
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
  preview: 6,
} as const;

export type NotificationMetadata = Record<string, unknown> | null | undefined;

const isSupportedDataProductPath = (targetUrl: string) =>
  /^\/data-products\/[^/?#]+(\?[^#]*)?(#.*)?$/.test(targetUrl);

export const getNotificationTargetHref = (
  metadata: NotificationMetadata
): string | null => {
  if (!metadata) {
    return null;
  }

  const targetUrl = metadata.target_url;
  if (typeof targetUrl === 'string' && isSupportedDataProductPath(targetUrl)) {
    return targetUrl;
  }

  if (
    metadata.target_type === NOTIFICATION_TARGET_TYPES.dataProductGovernance &&
    typeof metadata.data_product_id === 'string' &&
    metadata.data_product_id
  ) {
    return `/data-products/${metadata.data_product_id}?tab=${DATA_PRODUCT_TAB_QUERY_VALUES.governance}`;
  }

  return null;
};
