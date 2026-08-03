export const HOP_CHECKOUT_POLL_INTERVAL_MS = 15_000;
export const HOP_CHECKOUT_MAX_POLL_INTERVAL_MS = 120_000;

export function getHopCheckoutPollDelay(consecutiveFailures: number): number {
  const retryExponent = Math.min(Math.max(consecutiveFailures, 0), 3);

  return Math.min(
    HOP_CHECKOUT_POLL_INTERVAL_MS * 2 ** retryExponent,
    HOP_CHECKOUT_MAX_POLL_INTERVAL_MS
  );
}
