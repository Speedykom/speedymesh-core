import type {
  FetchBaseQueryError,
  FetchBaseQueryMeta,
} from '@reduxjs/toolkit/query/react';
import React from 'react';
import i18n from '../../i18n';
import SupportCodeToast from '../components/SupportCodeToast';
import { logger } from './logger';
import { reportGlobalError } from './globalNotificationStore';

type FailedQuery = { error?: FetchBaseQueryError; meta?: FetchBaseQueryMeta };

// RTK Query statuses that mean no response arrived at all.
const NETWORK_STATUSES = new Set(['FETCH_ERROR', 'TIMEOUT_ERROR']);

/**
 * The one place where a failed API call becomes a log line and, when the user
 * can act on it, an entry in the global error banner. Reports are deduplicated
 * by cause: many queries failing with the same support code, or while the
 * network is down, surface one banner, not one per query (reportGlobalError
 * skips a key already showing).
 */
export function reportApiFailure(result: FailedQuery): void {
  if (!result.error) {
    return;
  }
  const status = result.error.status;
  const supportCode =
    result.meta?.response?.headers.get('X-Request-ID') || undefined;

  logger.error('API request failed', { requestId: supportCode, status });

  if (typeof status === 'string' && NETWORK_STATUSES.has(status)) {
    reportGlobalError('api-error-network', i18n.t('apiError.network'));
    return;
  }

  if (supportCode && (typeof status !== 'number' || status >= 500)) {
    reportGlobalError(
      `api-error-${supportCode}`,
      <SupportCodeToast code={supportCode} />,
      // The request id is the one thing the user can hand support — don't
      // let it disappear on a timer before they've copied it.
      { sticky: true }
    );
  }
}
