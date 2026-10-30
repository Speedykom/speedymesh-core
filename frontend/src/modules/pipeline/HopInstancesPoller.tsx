import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { logger } from '@/common/utils/logger';
import { selectIsAuthenticated } from '@/modules/auth/auth';
import { useLazyHopInstancesCheckoutQuery } from '@/modules/pipeline/hop';
import { getHopCheckoutPollDelay } from '@/modules/pipeline/hop-polling';

export function HopInstancesPoller() {
  // please note that this polling does not affect the system or perform any harmful actions
  // it only checks whether the logged in user has a running hop instance (docker container)
  // the process follows a queue and specific conditions, for more details please refer to the documentation ...
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const [checkoutHopInstances] = useLazyHopInstancesCheckoutQuery();

  useEffect(() => {
    // The endpoint needs a user. Polling before the login has finished (or
    // after logout) only collects 401s, which surface as login errors.
    if (!isAuthenticated) return;

    let cancelled = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let consecutiveFailures = 0;

    const poll = async () => {
      try {
        const data = await checkoutHopInstances().unwrap();
        consecutiveFailures = 0;
        logger.debug('Hop instance poll completed', {
          hasData: Boolean(data),
        });
      } catch {
        consecutiveFailures += 1;
      }

      if (!cancelled) {
        timeout = setTimeout(
          () => void poll(),
          getHopCheckoutPollDelay(consecutiveFailures)
        );
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (timeout !== undefined) clearTimeout(timeout);
    };
  }, [checkoutHopInstances, isAuthenticated]);

  return null;
}
