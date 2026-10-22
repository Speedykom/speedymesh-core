import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface SegmentedOption<V extends string = string> {
  value: V;
  label: ReactNode;
  disabled?: boolean;
}

interface SegmentedControlProps<V extends string = string> {
  options: SegmentedOption<V>[];
  value: V;
  onChange: (value: V) => void;
  /** Accessible name of the group, e.g. "Date range". */
  'aria-label': string;
  /** `lg` matches a 44 px input (same height and border), for use in a toolbar next to one. */
  size?: 'sm' | 'md' | 'lg';
  /**
   * `solid` (default) fills the selection with the primary colour; `soft` uses
   * a pale primary tint with primary text, for a toggle that sits beside a
   * solid range selector.
   */
  tone?: 'solid' | 'soft';
  className?: string;
}

/**
 * Small single-choice segmented control (7d / 30d / 90d, Calls / Tokens).
 *
 * A WAI-ARIA radio group with a roving tabindex: Tab enters on the selected
 * option, arrow keys move to and select the next enabled one (wrapping), Home
 * and End jump to the ends. Controlled — the caller owns `value`. Visually the
 * same filled-primary selection as `GridListToggle`.
 */
export default function SegmentedControl<V extends string = string>({
  options,
  value,
  onChange,
  'aria-label': ariaLabel,
  size = 'md',
  tone = 'solid',
  className = '',
}: SegmentedControlProps<V>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const select = (from: number, step: number) => {
    for (let i = 1; i <= options.length; i += 1) {
      const index = (from + step * i + options.length * i) % options.length;
      if (!options[index].disabled) {
        refs.current[index]?.focus();
        onChange(options[index].value);
        return;
      }
    }
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault();
        select(index, 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault();
        select(index, -1);
        break;
      case 'Home':
        event.preventDefault();
        select(-1, 1);
        break;
      case 'End':
        event.preventDefault();
        select(options.length, -1);
        break;
      default:
        break;
    }
  };

  const selectedIndex = options.findIndex((option) => option.value === value);
  const tabbable = selectedIndex >= 0 ? selectedIndex : 0;

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`inline-flex items-center overflow-hidden rounded-[8px] border bg-white flex-shrink-0 ${
        size === 'lg' ? 'h-[44px] border-gray-200' : 'border-tremor-border'
      } ${className}`}
    >
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={option.disabled}
            tabIndex={index === tabbable ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
              size === 'sm'
                ? 'px-2.5 py-1 text-[12px]'
                : size === 'lg'
                  ? 'h-full px-4 text-[14px]'
                  : 'px-3.5 py-1.5 text-[13px]'
            } ${
              active
                ? tone === 'soft'
                  ? 'bg-primary-50 text-primary'
                  : 'bg-primary text-white'
                : 'bg-white text-muted hover:bg-gray-50'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
