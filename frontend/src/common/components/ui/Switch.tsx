import type { ReactNode } from 'react';

type SwitchSize = 'sm' | 'md' | 'lg';

interface SwitchProps {
  checked: boolean;
  /** Called with the requested next state. The caller owns `checked`. */
  onChange: (next: boolean) => void;
  /**
   * Accessible name. Required: the optional visible On/Off text describes the
   * state, not what the switch controls, so it cannot stand in for a name.
   */
  'aria-label': string;
  /** Optional id, e.g. for a `<label htmlFor>` elsewhere. */
  id?: string;
  /** Not operable: greyed out and not focusable. */
  disabled?: boolean;
  /**
   * A write is in flight. Blocks input like `disabled` and sets `aria-busy`, so
   * a pending save reads differently from a switch the user may not use.
   */
  busy?: boolean;
  /** Track/thumb size. `md` (default) 44x24, `lg` 48x28, `sm` 36x20. */
  size?: SwitchSize;
  /**
   * Colour of the track while off. `neutral` (default) is a grey track; `danger`
   * turns it red, for a switch where "off" is itself a state to be noticed, such
   * as the platform-wide AI switch.
   */
  offTone?: 'neutral' | 'danger';
  /**
   * Visible text beside the track, e.g. `{ on: 'On', off: 'Off' }`. Purely
   * visual and hidden from assistive tech, which already gets the state from
   * `aria-checked`. Omit to render the bare track.
   */
  stateLabel?: { on: ReactNode; off: ReactNode };
  /** Native tooltip, e.g. to say why the switch is disabled. */
  title?: string;
  className?: string;
}

const SIZES: Record<
  SwitchSize,
  { track: string; thumb: string; on: string; off: string }
> = {
  sm: {
    track: 'h-5 w-9',
    thumb: 'mt-[3px] h-3.5 w-3.5',
    on: 'translate-x-[19px]',
    off: 'translate-x-[3px]',
  },
  md: {
    track: 'h-6 w-11',
    thumb: 'mt-1 h-4 w-4',
    on: 'translate-x-6',
    off: 'translate-x-1',
  },
  lg: {
    track: 'h-7 w-12',
    thumb: 'mt-1 h-5 w-5',
    on: 'translate-x-6',
    off: 'translate-x-1',
  },
};

const OFF_TONES = {
  neutral: 'bg-tremor-border',
  danger: 'bg-danger',
} as const;

/**
 * Accessible on/off toggle (`role="switch"`), green (the brand primary) when on.
 *
 * Controlled and purely presentational: it reports the requested next state
 * through `onChange` and leaves any confirmation step, optimistic update or
 * write to the caller — a confirm-before-disable flow just ignores the `false`
 * request and opens its dialog instead. Activation by click, Space and Enter
 * comes from the native `<button>`.
 */
export default function Switch({
  checked,
  onChange,
  'aria-label': ariaLabel,
  id,
  disabled = false,
  busy = false,
  size = 'md',
  offTone = 'neutral',
  stateLabel,
  title,
  className = '',
}: SwitchProps) {
  const dims = SIZES[size];
  const control = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      title={title}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex flex-shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${dims.track} ${
        checked ? 'bg-primary' : OFF_TONES[offTone]
      } ${stateLabel ? '' : className}`}
    >
      <span
        aria-hidden="true"
        className={`inline-block transform rounded-full bg-white shadow transition-transform ${dims.thumb} ${
          checked ? dims.on : dims.off
        }`}
      />
    </button>
  );

  if (!stateLabel) return control;

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span
        aria-hidden="true"
        className="text-[13px] font-medium text-tremor-content-strong"
      >
        {checked ? stateLabel.on : stateLabel.off}
      </span>
      {control}
    </span>
  );
}
