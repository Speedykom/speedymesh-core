import { useCallback, useEffect, useRef, useState } from 'react';

// Must stay in sync with the `card-flash-stroke-spin` animation duration in
// globals.css — this is how long the stroke class is kept applied for.
const FLASH_DURATION_MS = 1700;

/**
 * Drives the traveling-stroke highlight (`card-flash-error` in globals.css)
 * on a page-level error banner, so a fresh action failure visibly draws the
 * eye even when its message text is identical to the previous one. Shared
 * across the list pages that show one InlineAlert banner for a per-item
 * action failure (data contracts, pipelines, access requests, ...).
 *
 * `flashKey` remounts the banner on each trigger so the CSS animation always
 * restarts from scratch; `isFlashing` gates the class so the stroke is
 * removed again once it's done playing, rather than sitting on the banner.
 */
export function useErrorFlash() {
  const [isFlashing, setIsFlashing] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const timeoutRef = useRef<number | null>(null);

  const triggerFlash = useCallback(() => {
    setFlashKey((key) => key + 1);
    setIsFlashing(true);
    if (timeoutRef.current) {
      window.clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = window.setTimeout(
      () => setIsFlashing(false),
      FLASH_DURATION_MS
    );
  }, []);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  return {
    isFlashing,
    flashKey,
    flashClassName: isFlashing ? 'card-flash-error' : '',
    triggerFlash,
  };
}
