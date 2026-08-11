import { Fragment, useRef, useEffect, useLayoutEffect, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';

type RadioListItem = {
  value: string;
  label: string;
  count?: number;
  dot?: string | null;
};

type ChipItem = {
  value: string;
  label: string;
  count?: number;
};

export type FilterSection =
  | {
      type: 'radio-list';
      label: string;
      value: string;
      onChange: (v: string) => void;
      options: RadioListItem[];
    }
  | {
      type: 'chip-group';
      label: string;
      value: string;
      onChange: (v: string) => void;
      options: ChipItem[];
    }
  | {
      type: 'chip-group-multi';
      label: string;
      value: string[];
      onChange: (v: string[]) => void;
      options: ChipItem[];
    }
  | {
      type: 'custom';
      label: string;
      content: React.ReactNode;
    };

function ChipButtonGroup({
  options,
  isActive,
  onSelect,
  activeBadgeStyle = 'solid',
}: {
  options: ChipItem[];
  isActive: (value: string) => boolean;
  onSelect: (value: string) => void;
  activeBadgeStyle?: 'solid' | 'translucent';
}) {
  return (
    <div className="flex flex-wrap gap-[6px]">
      {options.map((opt) => {
        const active = isActive(opt.value);
        return (
          <button
            key={opt.value}
            onClick={() => onSelect(opt.value)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[13px] border transition-colors ${
              active
                ? 'bg-[#56a09a] text-white border-[#56a09a]'
                : 'bg-white text-[#374151] border-[#e5e7eb] hover:border-[#56a09a] hover:text-[#56a09a]'
            }`}
          >
            {opt.label}
            {opt.count !== undefined && (
              <span
                className={`text-[12px] px-1.5 py-0.5 rounded-full ${
                  active
                    ? activeBadgeStyle === 'translucent'
                      ? 'bg-white/30 text-white'
                      : 'bg-[#56a09a] text-white'
                    : 'bg-[#f3f4f6] text-[#6b7280]'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface FilterPanelProps {
  sections: FilterSection[];
  activeCount: number;
  onClear: () => void;
  label: string;
  clearLabel: string;
  align?: 'left' | 'right';
  width?: string;
  /** Applied to the outer wrapper, e.g. `flex-1` to let the toggle grow to fill a toolbar row. */
  className?: string;
}

export function FilterPanel({
  sections,
  activeCount,
  onClear,
  label,
  clearLabel,
  align = 'right',
  width = 'w-72',
  className = '',
}: FilterPanelProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelStyle, setPanelStyle] = useState<React.CSSProperties>({});

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // The dropdown is anchored to the toggle button via absolute positioning,
  // which overflows off-screen once the button sits close to a screen edge
  // (common in the stacked mobile toolbar). Clamp it back into the viewport.
  useLayoutEffect(() => {
    if (!open || !ref.current || !panelRef.current) {
      setPanelStyle({});
      return;
    }

    const reposition = () => {
      if (!ref.current || !panelRef.current) return;
      const buttonRect = ref.current.getBoundingClientRect();
      const panelWidth = panelRef.current.offsetWidth;
      const margin = 16;
      const idealLeft =
        align === 'right' ? buttonRect.right - panelWidth : buttonRect.left;
      const clampedLeft = Math.min(
        Math.max(idealLeft, margin),
        window.innerWidth - panelWidth - margin
      );
      setPanelStyle({
        left: clampedLeft - buttonRect.left,
        right: 'auto',
        maxWidth: `calc(100vw - ${margin * 2}px)`,
      });
    };

    reposition();
    window.addEventListener('resize', reposition);
    return () => window.removeEventListener('resize', reposition);
  }, [open, align]);

  return (
    <div className={`relative ${className}`} ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center justify-center gap-2 h-[40px] px-4 w-full border rounded-[10px] text-[14px] transition-colors whitespace-nowrap ${
          activeCount > 0
            ? 'bg-[#eff6f5] border-[#56a09a] text-[#56a09a]'
            : 'bg-white border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb]'
        }`}
      >
        <SlidersHorizontal className="w-[16px] h-[16px]" />
        {label}
        {activeCount > 0 && (
          <span className="ml-1 w-5 h-5 rounded-full bg-[#56a09a] text-white text-[11px] flex items-center justify-center">
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          style={panelStyle}
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full mt-2 ${width} bg-white border border-[#e5e7eb] rounded-[14px] shadow-xl z-[30] overflow-hidden`}
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#f3f4f6]">
            <span className="text-[13px] font-semibold text-[#111827]">
              {label}
            </span>
            {activeCount > 0 && (
              <button
                onClick={onClear}
                className="flex items-center gap-1 text-[12px] text-[#56a09a] hover:text-[#4a908a]"
              >
                <X className="w-3 h-3" />
                {clearLabel}
              </button>
            )}
          </div>

          <div className="p-4 flex flex-col gap-5">
            {sections.map((section, idx) => (
              <Fragment key={idx}>
                {idx > 0 && <div className="h-px bg-[#f3f4f6]" />}
                <div>
                  <p className="text-[11px] font-semibold text-[#9ca3af] uppercase tracking-wide mb-2">
                    {section.label}
                  </p>
                  {section.type === 'radio-list' && (
                    <div className="flex flex-col gap-[2px]">
                      {section.options.map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => section.onChange(opt.value)}
                          className={`flex items-center justify-between w-full px-3 py-2 rounded-[8px] text-[13px] transition-colors ${
                            section.value === opt.value
                              ? 'bg-[#eff6f5] text-[#56a09a]'
                              : 'text-[#374151] hover:bg-[#f9fafb]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            {opt.dot && (
                              <span
                                className="w-2 h-2 rounded-full flex-shrink-0"
                                style={{ backgroundColor: opt.dot }}
                              />
                            )}
                            {opt.label}
                          </span>
                          {opt.count !== undefined && (
                            <span
                              className={`text-[12px] px-2 py-0.5 rounded-full ${
                                section.value === opt.value
                                  ? 'bg-[#56a09a] text-white'
                                  : 'bg-[#f3f4f6] text-[#6b7280]'
                              }`}
                            >
                              {opt.count}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                  {section.type === 'chip-group' && (
                    <ChipButtonGroup
                      options={section.options}
                      isActive={(v) => section.value === v}
                      onSelect={section.onChange}
                    />
                  )}
                  {section.type === 'chip-group-multi' && (
                    <ChipButtonGroup
                      options={section.options}
                      isActive={(v) => section.value.includes(v)}
                      onSelect={(v) =>
                        section.onChange(
                          section.value.includes(v)
                            ? section.value.filter((x) => x !== v)
                            : [...section.value, v]
                        )
                      }
                      activeBadgeStyle="translucent"
                    />
                  )}
                  {section.type === 'custom' && section.content}
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
