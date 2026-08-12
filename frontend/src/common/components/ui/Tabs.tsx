import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem<K extends string = string> {
  key: K;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
}

interface TabsProps<K extends string = string> {
  tabs: TabItem<K>[];
  activeKey: K;
  onChange: (key: K) => void;
  /** Wrapper spacing/util classes. Defaults to `mb-6`; pass to override. */
  className?: string;
}

/**
 * Standardized underline tab bar shared across pages so tab styling and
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

  return (
    <div
      role="tablist"
      className={`flex gap-5 sm:gap-8 border-b border-gray-200 overflow-x-auto scrollbar-none ${className}`}
    >
      {tabs.map(({ key, label, count, icon }, index) => {
        const active = activeKey === key;
        return (
          <button
            key={key}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(key)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`flex items-center gap-2 sm:gap-2.5 pb-3 sm:pb-3.5 border-b-2 flex-shrink-0 transition-colors ${
              active
                ? 'border-[#5ca69e] text-[#5ca69e]'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {icon && <span className="flex-shrink-0">{icon}</span>}
            <span className="text-[13.5px] sm:text-[14.5px] font-medium">
              {label}
            </span>
            {count !== undefined && (
              <span
                className={`py-0.5 px-2 rounded-md text-[11px] sm:text-[12px] font-semibold ${
                  active
                    ? 'bg-[#eef5f4] text-[#5ca69e]'
                    : 'bg-gray-100 text-gray-500'
                }`}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
