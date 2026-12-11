import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem<K extends string = string> {
  key: K;
  label: ReactNode;
  count?: number;
  /** How many items are new since the user last looked; shows a "N new" pill. */
  newCount?: number;
  icon?: ReactNode;
}

interface TabsProps<K extends string = string> {
  tabs: TabItem<K>[];
  activeKey: K;
  onChange: (key: K) => void;
  /** Wrapper spacing/util classes. Defaults to `mb-6`; pass to override. */
  className?: string;
  /** Text of the "new" pill for a count, so each language can pluralise it. */
  formatNew?: (count: number) => string;
  /**
   * `underline` (default) is the page-level tab bar. `pill` is the compact
   * sub-tab style: a row of rounded buttons with the active one filled in the
   * brand colour, for tabs nested inside a section that already has an
   * underline tab bar above it.
   */
  variant?: 'underline' | 'pill';
  /** Optional prefix for stable tab and panel ARIA relationships. */
  idBase?: string;
}

/**
 * Standardized tab bar (underline by default, optional pill variant) shared across pages so tab styling and
 * behavior stay consistent. Purely presentational — the caller owns
 * `activeKey` state and renders the corresponding tab content itself.
 *
 * Implements the WAI-ARIA "automatic activation" tabs pattern: Left/Right
 * move focus and activate (matching the existing click behavior), Home/End
 * jump to the first/last tab.
 */
export default function Tabs<K extends string = string>({
  tabs,
  activeKey,
  onChange,
  className = 'mb-6',
  formatNew = (count) => `${count} new`,
  variant = 'underline',
  idBase,
}: TabsProps<K>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const focusAndActivate = (index: number) => {
    const wrapped = (index + tabs.length) % tabs.length;
    tabRefs.current[wrapped]?.focus();
    onChange(tabs[wrapped].key);
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    switch (event.key) {
      case 'ArrowRight':
        event.preventDefault();
        focusAndActivate(index + 1);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        focusAndActivate(index - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusAndActivate(0);
        break;
      case 'End':
        event.preventDefault();
        focusAndActivate(tabs.length - 1);
        break;
      default:
        break;
    }
  };

  const pill = variant === 'pill';

  return (
    <div
      role="tablist"
      className={`flex overflow-x-auto scrollbar-none ${
        pill ? 'gap-2' : 'gap-5 sm:gap-8 border-b border-gray-200'
      } ${className}`}
    >
      {tabs.map(({ key, label, count, newCount, icon }, index) => {
        const active = activeKey === key;
        return (
          <button
            key={key}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            data-testid={`tab-${key}`}
            id={idBase ? `${idBase}-tab-${key}` : undefined}
            aria-controls={
              idBase && active ? `${idBase}-panel-${key}` : undefined
            }
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(key)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`flex items-center flex-shrink-0 transition-colors ${
              pill
                ? `gap-2 rounded-lg px-3.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
                    active
                      ? 'bg-primary text-white'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`
                : `gap-2 sm:gap-2.5 pb-3 sm:pb-3.5 border-b-2 ${
                    active
                      ? 'border-primary text-primary'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`
            }`}
          >
            {icon && <span className="flex-shrink-0">{icon}</span>}
            <span
              className={`font-medium ${
                pill ? 'text-[13px]' : 'text-[13.5px] sm:text-[14.5px]'
              }`}
            >
              {label}
            </span>
            {count !== undefined && (
              <span
                className={`py-0.5 px-2 rounded-md text-[11px] sm:text-[12px] font-semibold ${
                  pill && active
                    ? 'bg-white/20 text-white'
                    : active
                      ? 'bg-primary-50 text-primary'
                      : 'bg-gray-100 text-gray-500'
                }`}
              >
                {count}
              </span>
            )}
            {!!newCount && newCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 py-0.5 pl-1.5 pr-2 text-[10.5px] sm:text-[11px] font-semibold text-primary">
                <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-primary opacity-60 motion-safe:animate-ping" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
                </span>
                {formatNew(newCount)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
