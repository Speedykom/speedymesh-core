import type { ReactNode, ElementType } from 'react';

interface IconVariantProps {
  label: string;
  value: ReactNode;
  icon: ElementType;
  /** Tailwind bg + text color pair applied to the icon, e.g. "bg-primary/10 text-primary". */
  accent: string;
  /** 'row' (default): icon + value + label in a line. 'hero': bigger number, icon in a circle. */
  variant?: 'row' | 'hero';
}

interface BarVariantProps {
  label: string;
  value: ReactNode;
  /** no icon, label + value in a row with a colored left border. */
  variant: 'bar';
  /** Raw CSS color for the left border, e.g. "#ef4444". */
  borderColor?: string;
}

type StatCardProps = IconVariantProps | BarVariantProps;

export function StatCard(props: StatCardProps) {
  const { label, value } = props;

  if (props.variant === 'bar') {
    return (
      <div
        className="flex items-center justify-between p-4 rounded-lg border border-gray-100"
        style={{ borderLeftWidth: '4px', borderLeftColor: props.borderColor }}
      >
        <span className="text-[13px] text-gray-500">{label}</span>
        <span className="text-[22px] font-normal text-gray-900 leading-none">
          {value}
        </span>
      </div>
    );
  }

  const { icon: Icon, accent, variant = 'row' } = props;

  if (variant === 'hero') {
    return (
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm px-5 py-4">
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center mb-3 ${accent}`}
        >
          <Icon className="w-4 h-4" />
        </div>
        <p className="text-[22px] font-semibold text-gray-900 leading-none tracking-tight">
          {value}
        </p>
        <p className="text-[12px] text-gray-500 mt-1.5">{label}</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm px-5 py-4 flex items-center gap-4">
      <div
        className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${accent}`}
      >
        <Icon className="w-[18px] h-[18px]" />
      </div>
      <div className="min-w-0">
        <p className="text-xl font-semibold text-gray-900 leading-none truncate">{value}</p>
        <p className="text-xs text-gray-500 mt-0.5">{label}</p>
      </div>
    </div>
  );
}
