import { useEffect, useRef } from 'react';
import {
  useGetBadgeCountsQuery,
  useMarkBadgeSeenMutation,
} from '@/modules/access-request/access-request';
import type {
  BadgeCountsResponse,
  BadgePlace,
} from '@/modules/access-request/interface';

const NO_NEW: BadgeCountsResponse = {
  access_requests: { received: 0, mine: 0 },
  data_products: { team: 0, granted: 0 },
  data_contracts: { granted: 0 },
};

// How long a tab has to be open before what is in it counts as seen.
const SEEN_AFTER_MS = 1000;

/**
 * How many new things are waiting. New items come from other people, so the
 * count is checked now and then rather than only when the page loads.
 */
export const useBadgeCounts = (skip = false) => {
  const { data } = useGetBadgeCountsQuery(undefined, {
    skip,
    pollingInterval: 60_000,
  });
  return data ?? NO_NEW;
};

/**
 * Marks a place as seen once the user has been looking at it for a moment,
 * so its badge goes away. `count` is what is currently new there; nothing is
 * sent when there is nothing new.
 *
 * The count comes from a poll that the list on screen never saw, so the list
 * is refreshed first and the wait only starts once it has loaded. Otherwise
 * something that arrived while the tab was open would be marked as seen without
 * ever having been shown. If the refresh fails, the badge stays until it
 * can be shown.
 */
export const useMarkSeenWhileOpen = (
  place: BadgePlace,
  isOpen: boolean,
  count: number,
  refreshList: () => unknown
) => {
  const [markSeen] = useMarkBadgeSeenMutation();
  const refreshRef = useRef(refreshList);
  refreshRef.current = refreshList;

  useEffect(() => {
    if (!isOpen || count <= 0) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    Promise.resolve(refreshRef.current()).then(
      (result) => {
        // RTK Query answers a failed refresh with isError set instead of
        // rejecting. Nothing was shown then, so nothing is marked as seen.
        const failed = (result as { isError?: boolean } | undefined)?.isError;
        if (cancelled || failed) return;
        timer = setTimeout(() => {
          markSeen({ place });
        }, SEEN_AFTER_MS);
      },
      () => undefined
    );
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [isOpen, count, place, markSeen]);
};
