// The spotlight of a step normally frames the step's own target. In the
// assistant's walkthrough the person really uses the page, and a dropdown that
// opens under the target (the team or admin selector) is not part of the
// target's box, so it fell outside the spotlight, dimmed and cut off.
//
// The spotlight of such a step frames a hidden stand-in element instead. This
// keeps it on the target plus any open list attached to it, and react-joyride
// redraws the spotlight whenever the stand-in changes size.

/** Marks the open list of a dropdown, see ui/Dropdown. */
export const TOUR_POPOVER_ATTRIBUTE = 'data-tour-popover';

// Room kept around the framed area, like the spotlight's own padding.
const PADDING = 6;
// A list counts as attached to the target when it starts this close to it.
const ATTACH_DISTANCE = 24;

let standIn: HTMLElement | null = null;
let standInTarget: string | null = null;
let frame = 0;

type Box = { top: number; left: number; right: number; bottom: number };

const toBox = (rect: DOMRect): Box => ({
  top: rect.top,
  left: rect.left,
  right: rect.right,
  bottom: rect.bottom,
});

/** The target's box, grown to take in the open lists attached to it. */
export function framedBox(
  target: Box,
  popovers: Box[],
  attachDistance = ATTACH_DISTANCE
): Box {
  const box = { ...target };
  for (const popover of popovers) {
    const overlapsHorizontally =
      popover.left < target.right && popover.right > target.left;
    const attached =
      popover.top <= target.bottom + attachDistance &&
      popover.bottom >= target.top - attachDistance;
    if (!overlapsHorizontally || !attached) continue;
    box.top = Math.min(box.top, popover.top);
    box.left = Math.min(box.left, popover.left);
    box.right = Math.max(box.right, popover.right);
    box.bottom = Math.max(box.bottom, popover.bottom);
  }
  return box;
}

function place(el: HTMLElement, selector: string) {
  const target = document.querySelector(selector);
  if (!target) return;
  const popovers = Array.from(
    document.querySelectorAll(`[${TOUR_POPOVER_ATTRIBUTE}]`)
  ).map((popover) => toBox(popover.getBoundingClientRect()));
  const box = framedBox(toBox(target.getBoundingClientRect()), popovers);
  const next = {
    top: Math.round(box.top - PADDING),
    left: Math.round(box.left - PADDING),
    width: Math.round(box.right - box.left + PADDING * 2),
    height: Math.round(box.bottom - box.top + PADDING * 2),
  };
  const moved =
    el.style.top !== `${next.top}px` || el.style.left !== `${next.left}px`;
  el.style.top = `${next.top}px`;
  el.style.left = `${next.left}px`;
  el.style.width = `${next.width}px`;
  el.style.height = `${next.height}px`;
  // react-joyride notices a size change by itself but only hears about a move
  // through scroll and resize.
  if (moved) window.dispatchEvent(new Event('resize'));
}

/** The element a step's spotlight should frame in place of `selector`. */
export function followSpotlight(selector: string): HTMLElement {
  if (standIn && standInTarget === selector) return standIn;
  stopFollowingSpotlight();
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText =
    'position:fixed;pointer-events:none;visibility:hidden;margin:0;';
  document.body.appendChild(el);
  standIn = el;
  standInTarget = selector;
  place(el, selector);
  const tick = () => {
    if (standIn !== el) return;
    place(el, selector);
    frame = window.requestAnimationFrame(tick);
  };
  frame = window.requestAnimationFrame(tick);
  return el;
}

export function stopFollowingSpotlight() {
  window.cancelAnimationFrame(frame);
  standIn?.remove();
  standIn = null;
  standInTarget = null;
}
