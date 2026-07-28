import type { ReactNode, ElementType } from 'react';

interface StatCardProps {
  label: string;
  value: ReactNode;
  icon: ElementType;
  /** Tailwind bg + text color pair applied to the icon, e.g. "bg-primary/10 text-primary". */
  accent: string;
  /** 'row' (default): icon + value + label in a line. 'hero': bigger number, icon in a circle. */
  variant?: 'row' | 'hero';
}

export function StatCard({ label, value, icon: Icon, accent, variant = 'row' }: StatCardProps) {
  if (variant === 'hero') {
    return (
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm px-5 py-5">
        <div
          className={`w-[38px] h-[38px] rounded-full flex items-center justify-center mb-3.5 ${accent}`}
        >
          <Icon className="w-[18px] h-[18px]" />
        </div>
        <p className="text-[30px] font-bold text-gray-900 leading-none tracking-tight">
          {value}
        </p>
        <p className="text-[12.5px] text-gray-500 mt-1.5">{label}</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm px-5 py-4 flex items-center gap-4">
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center ${accent}`}
      >
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900 leading-none">{value}</p>
        <p className="text-xs text-gray-500 mt-0.5">{label}</p>
      </div>
    </div>
  );
}
