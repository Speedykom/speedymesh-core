import { useCallback, useEffect, useId } from 'react';

// The popups that are open, in the order they opened: the last one is on top.
// A popup that opens over another one (a confirmation over a wizard) must be
// the only one to answer Escape, so a single press never closes both and
// loses what the person was filling in.
const stack: string[] = [];

/**
 * Registers a popup while it is open and returns `claimEscape`, to call with an
 * Escape key event: it is true for the popup on top, once per press.
 *
 * Claiming marks the event as handled, so the answer does not depend on which
 * popup's listener runs first, or on whether a popup on top has already
 * unmounted by the time a lower one is asked.
 */
export function usePopupStack(open: boolean) {
  const id = useId();

  useEffect(() => {
    if (!open) return;
    stack.push(id);
    return () => {
      const index = stack.lastIndexOf(id);
      if (index !== -1) stack.splice(index, 1);
    };
  }, [open, id]);

  return useCallback(
    (event: KeyboardEvent) => {
      if (event.defaultPrevented || stack[stack.length - 1] !== id) {
        return false;
      }
      event.preventDefault();
      return true;
    },
    [id]
  );
}
