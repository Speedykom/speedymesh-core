import type { ReactNode } from 'react';

interface SectionProps {
  /** Section header title. */
  title: ReactNode;
  /** Optional content aligned to the right of the title (e.g. a button). */
  action?: ReactNode;
  /** Section body. */
  children: ReactNode;
  /** Wrapper spacing/util classes appended to the card. */
  className?: string;
}

/**
 * Standard bordered card used to group a titled block of content inside a
 * tab panel (e.g. "Contract Metadata", "Status & Ownership"). Stack multiple
 * Sections with a wrapping `flex flex-col gap-*` (and an `<hr>` between them,
 * if a divider is wanted) — the component itself only owns one block.
 */
export default function Section({
  title,
  action,
  children,
  className = '',
}: SectionProps) {
  return (
    <div
      className={`bg-white border border-[#EBE6E8] rounded-lg p-6 flex flex-col gap-4 ${className}`}
    >
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-[16px] font-semibold leading-6 text-[#0B0B0B]">
          {title}
        </h3>
        {action && <div className="flex-shrink-0">{action}</div>}
      </div>
      {children}
    </div>
  );
}
