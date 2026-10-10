import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface CardButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode;
  /**
   * Leave it out for a card that just opens something. Pass true or false for a
   * card the person picks among several: it gets a thicker border and the
   * selected one is outlined in the brand colour and announced as pressed.
   */
  selected?: boolean;
  /** Padding and layout of the content, e.g. `p-5` or `p-6 group`. */
  className?: string;
}

/**
 * A whole card that is one button: an overview tile that opens a page, or one
 * option in a "choose one" list. The look (border, radius, hover, focus) lives
 * here so every card button in the app is the same; the content is yours.
 */
export default function CardButton({
  children,
  selected,
  className = '',
  type = 'button',
  ...rest
}: CardButtonProps) {
  const selectable = selected !== undefined;
  const tone = selected
    ? 'border-2 border-primary bg-primary-50/50'
    : selectable
      ? 'border-2 border-hairline bg-white hover:border-secondary-300'
      : 'border border-hairline bg-white hover:border-primary/40';
  return (
    <button
      type={type}
      aria-pressed={selectable ? selected : undefined}
      className={`text-left rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${tone} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
