import type { ReactNode } from 'react';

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
 */
export default function Tabs<K extends string = string>({
  tabs,
  activeKey,
  onChange,
  className = 'mb-6',
}: TabsProps<K>) {
  return (
    <div
      className={`flex gap-5 sm:gap-8 border-b border-gray-200 overflow-x-auto scrollbar-none ${className}`}
    >
      {tabs.map(({ key, label, count, icon }) => {
        const active = activeKey === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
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
