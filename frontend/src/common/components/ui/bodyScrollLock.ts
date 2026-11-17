import { useEffect } from 'react';

// How many popups hold the page's scroll lock right now. The page scrolls
// again only when the last one lets go, so a popup over another one, or two
// popups closing in any order, never leave the page locked or unlocked early.
let holders = 0;
let overflowBefore = '';

/**
 * Stops the page behind from scrolling while `locked` is true. The lock is
 * released when `locked` turns false, not only when the component unmounts: a
 * popup that stays mounted while closed (the search palette in the top bar)
 * must give the page its scroll back too.
 */
export function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    if (holders === 0) {
      overflowBefore = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    holders += 1;
    return () => {
      holders -= 1;
      if (holders === 0) document.body.style.overflow = overflowBefore;
    };
  }, [locked]);
}
