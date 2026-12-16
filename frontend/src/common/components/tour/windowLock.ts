/**
 * While the guide walks someone through a create window (SPEED-2095), only
 * what the current card is about can be used, so no step is skipped:
 *
 * - `all`: a step's overview card. The window can be read, not used.
 * - `field`: a field's card. Only that field (the ringed one) can be used,
 *   and what using it brings up in the window (`also`, e.g. the row a column
 *   is typed into after "Add a column").
 * - `field-next`: the step's last field. That field, and the window's own Next
 *   (or create button) to go on.
 * - `next`: a step with no field to fill in. Only the window's Next.
 *
 * Leaving always works: Cancel and the close cross are never locked. Presses
 * on a locked part are stopped here, before the page sees them (POINTER_EVENTS);
 * the mouse wheel and touch scrolling are left alone, so the window can still
 * be scrolled and read. The keyboard is held by moving focus away from
 * anything locked and keeping Tab inside the window, and Enter-for-Next
 * shortcuts check `nextIsLocked`. globals.css only makes it look locked.
 */
export type WindowLock = 'all' | 'field' | 'field-next' | 'next';

const ALWAYS = '[data-entity-action="cancel"], [data-entity-action="close"]';
const NEXT = '[data-entity-action="next"]';
// How long after a field's card opens the cursor is put in the field.
const FOCUS_DELAY_MS = 150;
// What a press on a locked part sets off; none of them scrolls. Touch events
// are left out, so a finger can still scroll the window: the tap that follows
// arrives as a click and is stopped then.
const POINTER_EVENTS = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
  'dragstart',
] as const;

/** Whether `el`, inside the locked window, can be used. */
export function isUsable(
  el: Element,
  lock: WindowLock,
  field: Element | null,
  /** Parts that go with the field, matched when used: they may only appear
   * once the field is used. */
  also?: string
): boolean {
  if (el.closest(ALWAYS)) return true;
  if (field && field.contains(el)) return true;
  if (field && also && el.closest(also)) return true;
  if ((lock === 'next' || lock === 'field-next') && el.closest(NEXT))
    return true;
  return false;
}

/** Whether the window around `el` is locked so that its Next can't be used,
 * so a shortcut for Next (Enter in a field) must not move on either. */
export function nextIsLocked(el: Element): boolean {
  const lock = el.closest('[data-tour-lock]')?.getAttribute('data-tour-lock');
  return lock === 'all' || lock === 'field';
}

const FOCUSABLE =
  'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Locks `panel` the way the card asks; returns the undo. */
export function lockWindow(
  panel: Element,
  lock: WindowLock,
  fieldSelector?: string,
  /** Someone clicked a locked part: the card tells them what to do instead. */
  onBlocked?: () => void,
  /** Someone used what can be used (a click or typing in it). */
  onUsed?: () => void,
  /** Parts of the window that go with the field (see isUsable). */
  also?: string
): () => void {
  const field = fieldSelector ? document.querySelector(fieldSelector) : null;
  panel.setAttribute('data-tour-lock', lock);

  // A press on a locked part is stopped on its way down, on the document, so
  // neither the part nor the page's own handlers see it. A click on it (or on
  // the window around the parts) is never silent: the card answers it.
  const onPointer = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element) || !panel.contains(target)) return;
    if (target !== panel && isUsable(target, lock, field, also)) {
      if (event.type === 'click') onUsed?.();
      return;
    }
    if (target !== panel) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (event.type === 'click') onBlocked?.();
  };
  POINTER_EVENTS.forEach((type) =>
    document.addEventListener(type, onPointer, true)
  );
  const onInput = () => onUsed?.();
  panel.addEventListener('input', onInput);

  // The parts that go with the field can be used too, and look it (see
  // globals.css). They can appear any time (a new row after "Add a column"), so they are marked
  // again whenever the window changes.
  const ALSO_CLASS = 'tour-field-also';
  const markAlso = () => {
    if (!field || !also) return;
    panel.querySelectorAll(also).forEach((el) => {
      if (!el.classList.contains(ALSO_CLASS)) el.classList.add(ALSO_CLASS);
    });
  };
  markAlso();
  const observer =
    field && also && typeof MutationObserver !== 'undefined'
      ? new MutationObserver(markAlso)
      : null;
  observer?.observe(panel, { childList: true, subtree: true });

  // Tab must not reach a locked field either.
  const onFocus = (event: FocusEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !panel.contains(target)) return;
    if (!isUsable(target, lock, field, also)) target.blur();
  };
  document.addEventListener('focusin', onFocus, true);

  // Tab goes round what can be used and never leaves the window: skipping a
  // locked part would drop the cursor out of it.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const from = document.activeElement;
    if (from && from !== document.body && !panel.contains(from)) return;
    const usable = Array.from(
      panel.querySelectorAll<HTMLElement>(FOCUSABLE)
    ).filter(
      (el) =>
        !el.hasAttribute('disabled') &&
        el.tabIndex >= 0 &&
        isUsable(el, lock, field, also)
    );
    event.preventDefault();
    if (usable.length === 0) return;
    const at = from instanceof HTMLElement ? usable.indexOf(from) : -1;
    const step = event.shiftKey ? -1 : 1;
    const next =
      at === -1
        ? usable[event.shiftKey ? usable.length - 1 : 0]
        : usable[(at + step + usable.length) % usable.length];
    next.focus({ preventScroll: true });
  };
  document.addEventListener('keydown', onKeyDown, true);

  // A field's card puts the cursor in it, so typing can start at once.
  const box = field?.matches('input, textarea, button')
    ? field
    : field?.querySelector('input, textarea, button');
  // Once the card has settled: the card itself takes the focus when it opens.
  const focusTimer = window.setTimeout(() => {
    if (box instanceof HTMLElement && !box.hasAttribute('disabled')) {
      box.focus({ preventScroll: true });
    }
  }, FOCUS_DELAY_MS);

  return () => {
    window.clearTimeout(focusTimer);
    POINTER_EVENTS.forEach((type) =>
      document.removeEventListener(type, onPointer, true)
    );
    panel.removeEventListener('input', onInput);
    observer?.disconnect();
    panel
      .querySelectorAll(`.${ALSO_CLASS}`)
      .forEach((el) => el.classList.remove(ALSO_CLASS));
    document.removeEventListener('focusin', onFocus, true);
    document.removeEventListener('keydown', onKeyDown, true);
    if (panel.getAttribute('data-tour-lock') === lock) {
      panel.removeAttribute('data-tour-lock');
    }
  };
}
