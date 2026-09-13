import type {
  FetchBaseQueryError,
  FetchBaseQueryMeta,
} from '@reduxjs/toolkit/query/react';
import React from 'react';
import { toast } from 'react-toastify';
import i18n from '../../i18n';
import SupportCodeToast from '../components/SupportCodeToast';
import { logger } from './logger';

type FailedQuery = { error?: FetchBaseQueryError; meta?: FetchBaseQueryMeta };

// RTK Query statuses that mean no response arrived at all.
const NETWORK_STATUSES = new Set(['FETCH_ERROR', 'TIMEOUT_ERROR']);

/**
 * The one place where a failed API call becomes a log line and, when the user
 * can act on it, a toast. Toasts are deduplicated by cause: many queries
 * failing with the same support code, or while the network is down, produce
 * one toast, not one per query (react-toastify skips a toastId already shown).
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
    toast.error(i18n.t('apiError.network'), { toastId: 'api-error-network' });
    return;
  }

  if (supportCode && (typeof status !== 'number' || status >= 500)) {
    toast.error(<SupportCodeToast code={supportCode} />, {
      toastId: `api-error-${supportCode}`,
    });
  }
}
