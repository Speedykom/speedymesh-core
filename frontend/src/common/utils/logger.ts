/* eslint-disable no-console */

type LogContext = unknown[];

const isDevelopment = process.env.NODE_ENV !== 'production';

export const logger = {
  debug: (...context: LogContext) => {
    if (isDevelopment) {
      console.debug(...context);
    }
  },
  info: (...context: LogContext) => {
    if (isDevelopment) {
      console.info(...context);
    }
  },
  warn: (...context: LogContext) => {
    if (isDevelopment) {
      console.warn(...context);
    }
  },
  error: (...context: LogContext) => {
    console.error(...context);
  },
};
