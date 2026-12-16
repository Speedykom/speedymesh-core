/** Below this width a create window does not move aside (see Modal's
 * `dockedForTour`), so there is no room for the card next to it. */
export const WINDOW_CARD_SIDE_BY_SIDE_MIN_WIDTH = 1024;

/** Where the card of a create window step sits: next to the window on wide
 * screens; on narrower ones, across the bottom of the screen on top of the
 * window, which leaves room above the card for itself (see Modal). Placed
 * beside the window there, the card would fall off the screen and its Next
 * could not be pressed. Checked each time the card is placed, so turning a
 * phone or resizing the browser moves it. */
export const WINDOW_CARD_FLOATING = {
  strategy: 'fixed' as const,
  middleware: [
    {
      name: 'tourCardAtBottomOnNarrowScreens',
      fn: ({
        x,
        y,
        rects,
      }: {
        x: number;
        y: number;
        rects: { floating: { width: number; height: number } };
      }) =>
        window.innerWidth >= WINDOW_CARD_SIDE_BY_SIDE_MIN_WIDTH
          ? { x, y }
          : {
              x: Math.max(0, (window.innerWidth - rects.floating.width) / 2),
              y: Math.max(0, window.innerHeight - rects.floating.height - 12),
            },
    },
  ],
};
