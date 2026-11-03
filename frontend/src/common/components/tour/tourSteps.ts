/** A message when the real button of the form the tour is walking through is
 * disabled, else null. The tour asks the button itself, so it can never let
 * the admin on to a last step whose button cannot be clicked: the form's own
 * rule decides, not a copy of it. */
export function disabledButtonError(
  testId: string,
  message: string
): string | null {
  const button = document.querySelector<HTMLButtonElement>(
    `[data-testid="${testId}"]`
  );
  return button?.disabled ? message : null;
}
