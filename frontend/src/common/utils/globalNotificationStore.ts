import type { ReactNode } from 'react';

type Listener = () => void;

export type GlobalNotificationVariant =
  | 'success'
  | 'error'
  | 'warning'
  | 'info';

export interface GlobalNotificationState {
  /** Unique per report call — lets several notifications stack at once. */
  id: string;
  /** Dedup key — mirrors the old toastId behavior: a second report with the same key while one is already queued is a no-op. */
  key: string;
  variant: GlobalNotificationVariant;
  message: ReactNode;
  /**
   * Skips the auto-dismiss timer regardless of variant — for a message the
   * user needs time to act on (e.g. a support code to copy) rather than just
   * read. Stays queued until manually dismissed, and is never trimmed.
   */
  sticky?: boolean;
}

export interface ReportOptions {
  sticky?: boolean;
}

// Older non-sticky items past this depth are dropped rather than queued
// indefinitely. Sticky items are never dropped: a support code the user has
// not seen yet must not disappear just because newer errors arrived. The
// banner renders at most MAX_VISIBLE_NOTIFICATIONS; anything behind those
// waits its turn instead of stacking visibly.
const MAX_QUEUED = 3;
export const MAX_VISIBLE_NOTIFICATIONS = 3;

let queue: GlobalNotificationState[] = [];
let nextId = 0;
const listeners = new Set<Listener>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

function report(
  key: string,
  variant: GlobalNotificationVariant,
  message: ReactNode,
  options?: ReportOptions
): void {
  if (queue.some((entry) => entry.key === key)) return;
  nextId += 1;
  let nonSticky = 0;
  queue = [
    { id: `gn${nextId}`, key, variant, message, sticky: options?.sticky },
    ...queue,
  ].filter((entry) => entry.sticky || ++nonSticky <= MAX_QUEUED);
  notify();
}

export function reportGlobalError(
  key: string,
  message: ReactNode,
  options?: ReportOptions
): void {
  report(key, 'error', message, options);
}

export function reportGlobalSuccess(key: string, message: ReactNode): void {
  report(key, 'success', message);
}

export function reportGlobalWarning(key: string, message: ReactNode): void {
  report(key, 'warning', message);
}

export function reportGlobalInfo(key: string, message: ReactNode): void {
  report(key, 'info', message);
}

/** Dismiss one queued notification by id. */
export function dismissGlobalNotification(id: string): void {
  const next = queue.filter((entry) => entry.id !== id);
  if (next.length === queue.length) return;
  queue = next;
  notify();
}

/** Clear every queued notification — used when a fresh sign-in/sign-out makes stale ones irrelevant. */
export function clearGlobalNotification(): void {
  if (queue.length === 0) return;
  queue = [];
  notify();
}

export function getGlobalNotifications(): GlobalNotificationState[] {
  return queue;
}

export function subscribeGlobalNotification(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
