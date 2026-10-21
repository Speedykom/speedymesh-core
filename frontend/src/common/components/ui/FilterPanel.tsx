import { Fragment, useRef, useEffect, useLayoutEffect, useState } from 'react';
import Button from '@/common/components/ui/Button';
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
                ? 'bg-primary text-white border-primary'
                : 'bg-white text-tremor-content-emphasis border-tremor-border hover:border-primary hover:text-primary'
            }`}
          >
            {opt.label}
            {opt.count !== undefined && (
              <span
                className={`text-[12px] px-1.5 py-0.5 rounded-full ${
                  active
                    ? activeBadgeStyle === 'translucent'
                      ? 'bg-white/30 text-white'
                      : 'bg-primary text-white'
                    : 'bg-tremor-background-subtle text-tremor-content'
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
  /** Applied to the toggle button, e.g. for tour/test targeting. */
  testId?: string;
  /** Forces the panel open (e.g. the product tour walking through its filters) without taking over normal toggle/outside-click behavior. */
  forceOpen?: boolean;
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
  testId,
  forceOpen = false,
}: FilterPanelProps) {
  const [open, setOpen] = useState(false);

  // Bidirectional: a caller that forces this open (the tour's filter step)
  // also needs it to close again once it moves past that step. A one-way
  // "only open" sync left the panel stuck open for the rest of the tour —
  // and since the tour blocks outside clicks (`blockTargetInteraction`),
  // there was no way for the admin to close it either. Safe for every
  // other caller too: `forceOpen` defaults to `false` and stays constant
  // when unused, so this never fires for them beyond the initial no-op.
  useEffect(() => {
    setOpen(forceOpen);
  }, [forceOpen]);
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
  // (common in a stacked mobile toolbar). Clamp it back into the viewport.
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
        data-testid={testId}
        className={`flex items-center justify-center gap-2 h-[40px] px-4 w-full border rounded-[10px] text-[14px] transition-colors whitespace-nowrap ${
          activeCount > 0
            ? 'bg-primary-50 border-primary text-primary'
            : 'bg-white border-tremor-border text-tremor-content-emphasis hover:bg-tremor-background-muted'
        }`}
      >
        <SlidersHorizontal className="w-[16px] h-[16px]" />
        {label}
        {activeCount > 0 && (
          <span className="ml-1 w-5 h-5 rounded-full bg-primary text-white text-[11px] flex items-center justify-center">
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          style={panelStyle}
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full mt-2 ${width} bg-white border border-tremor-border rounded-[14px] shadow-xl z-[30] overflow-hidden`}
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-tremor-background-subtle">
            <span className="text-[13px] font-semibold text-tremor-content-strong">
              {label}
            </span>
            {activeCount > 0 && (
              <Button variant="link" size="xs" icon={X} onClick={onClear}>
                {clearLabel}
              </Button>
            )}
          </div>

          <div className="p-4 flex flex-col gap-5">
            {sections.map((section, idx) => (
              <Fragment key={idx}>
                {idx > 0 && (
                  <div className="h-px bg-tremor-background-subtle" />
                )}
                <div>
                  <p className="text-[11px] font-semibold text-tremor-content-subtle uppercase tracking-wide mb-2">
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
                              ? 'bg-primary-50 text-primary'
                              : 'text-tremor-content-emphasis hover:bg-tremor-background-muted'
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
                                  ? 'bg-primary text-white'
                                  : 'bg-tremor-background-subtle text-tremor-content'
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
