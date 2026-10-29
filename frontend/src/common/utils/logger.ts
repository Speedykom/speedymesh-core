const logEvents = [
  'API request failed',
  'Accessible name validation failed',
  'Data contract deletion failed',
  'Data product merge failed',
  'Exposure details loaded',
  'Hop instance poll completed',
  'Hop logout failed',
  'Invalid navigation item dropped',
  'Keycloak sign-in failed',
  'Logout failed',
  'Notification clear failed',
  'Notification mark-all-read failed',
  'Notification mark-read failed',
  'Pipeline deletion failed',
  'Shared data download failed',
  'Team member deletion failed',
  'Unhandled UI error',
] as const;

type LogEvent = (typeof logEvents)[number];
type LogLevel = 'debug' | 'error' | 'info' | 'warn';
type SafeErrorType =
  | 'Error'
  | 'EvalError'
  | 'RangeError'
  | 'ReferenceError'
  | 'SyntaxError'
  | 'TypeError'
  | 'URIError'
  | 'UnknownError';
type SafeStatus =
  | number
  | 'CUSTOM_ERROR'
  | 'FETCH_ERROR'
  | 'PARSING_ERROR'
  | 'TIMEOUT_ERROR';
type SafeLogValue = boolean | number | string;

type SafeLogMetadata = Readonly<{
  errorType?: SafeErrorType;
  hasData?: boolean;
  requestId?: string;
  status?: SafeStatus;
}>;

const isDevelopment = process.env.NODE_ENV !== 'production';
const logEventSet = new Set<string>(logEvents);
const safeErrorTypes = new Set<SafeErrorType>([
  'Error',
  'EvalError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'TypeError',
  'UnknownError',
  'URIError',
]);
const safeStatusNames = new Set<SafeStatus>([
  'CUSTOM_ERROR',
  'FETCH_ERROR',
  'PARSING_ERROR',
  'TIMEOUT_ERROR',
]);
const safeRequestId = /^[A-Za-z0-9._-]{1,64}$/;

export function errorMetadata(error: unknown): SafeLogMetadata {
  try {
    if (!(error instanceof Error)) {
      return { errorType: 'UnknownError' };
    }

    return {
      errorType: safeErrorTypes.has(error.name as SafeErrorType)
        ? (error.name as SafeErrorType)
        : 'UnknownError',
    };
  } catch {
    return { errorType: 'UnknownError' };
  }
}

function ownDataValue(metadata: object, key: keyof SafeLogMetadata): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(metadata, key);
  return descriptor && 'value' in descriptor ? descriptor.value : undefined;
}

function sanitizeMetadata(
  metadata: SafeLogMetadata | undefined
): Record<string, SafeLogValue> | undefined {
  if (!metadata || typeof metadata !== 'object') {
    return undefined;
  }

  try {
    if (Array.isArray(metadata)) {
      return undefined;
    }

    const safe: Record<string, SafeLogValue> = {};
    const errorType = ownDataValue(metadata, 'errorType');
    const hasData = ownDataValue(metadata, 'hasData');
    const requestId = ownDataValue(metadata, 'requestId');
    const status = ownDataValue(metadata, 'status');
    if (
      typeof errorType === 'string' &&
      safeErrorTypes.has(errorType as SafeErrorType)
    ) {
      safe.errorType = errorType;
    }
    if (typeof hasData === 'boolean') {
      safe.hasData = hasData;
    }
    if (typeof requestId === 'string' && safeRequestId.test(requestId)) {
      safe.requestId = requestId;
    }
    if (
      (typeof status === 'number' &&
        Number.isInteger(status) &&
        status >= 100 &&
        status <= 599) ||
      (typeof status === 'string' && safeStatusNames.has(status as SafeStatus))
    ) {
      safe.status = status;
    }
    return Object.keys(safe).length > 0 ? safe : undefined;
  } catch {
    return undefined;
  }
}

// Static sink map: the logging guard sanctions only the direct
// console.<method> form, even in this file, so the level never selects a
// console member dynamically. Arrow wrappers (not detached references):
// console methods throw Illegal invocation in receiver-sensitive engines
// when called without console as their receiver.
const consoleSinks: Record<LogLevel, (...args: unknown[]) => void> = {
  debug: (...args) => console.debug(...args),
  info: (...args) => console.info(...args),
  warn: (...args) => console.warn(...args),
  error: (...args) => console.error(...args),
};

function write(
  level: LogLevel,
  event: LogEvent,
  metadata?: SafeLogMetadata
): void {
  const sink = consoleSinks[level];
  if (!logEventSet.has(event)) {
    sink('Frontend log event rejected');
    return;
  }

  const safeMetadata = sanitizeMetadata(metadata);
  if (safeMetadata) {
    sink(event, safeMetadata);
  } else {
    sink(event);
  }
}

export const logger = {
  debug: (event: LogEvent, metadata?: SafeLogMetadata) => {
    if (isDevelopment) {
      write('debug', event, metadata);
    }
  },
  info: (event: LogEvent, metadata?: SafeLogMetadata) => {
    if (isDevelopment) {
      write('info', event, metadata);
    }
  },
  warn: (event: LogEvent, metadata?: SafeLogMetadata) => {
    if (isDevelopment) {
      write('warn', event, metadata);
    }
  },
  error: (event: LogEvent, metadata?: SafeLogMetadata) => {
    write('error', event, metadata);
  },
};
