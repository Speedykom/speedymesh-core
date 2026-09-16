import { LayoutGrid, List } from 'lucide-react';

interface GridListToggleProps {
  value: 'grid' | 'list';
  onChange: (value: 'grid' | 'list') => void;
  /** Splits the two buttons evenly across the container's width instead of
   * staying at their fixed compact size. Off by default so existing
   * toolbars (pipelines, data contracts, data catalog) keep their current
   * compact look. */
  stretch?: boolean;
}

export default function GridListToggle({
  value,
  onChange,
  stretch = false,
}: GridListToggleProps) {
  return (
    <div
      className={`flex items-center border border-[#e5e7eb] rounded-[8px] overflow-hidden flex-shrink-0 ${stretch ? 'w-full sm:w-auto' : ''}`}
    >
      <button
        type="button"
        onClick={() => onChange('grid')}
        className={`h-[40px] ${stretch ? 'flex-1 sm:flex-none sm:w-[40px]' : 'w-[40px]'} flex items-center justify-center transition-colors ${
          value === 'grid'
            ? 'bg-primary text-white'
            : 'bg-white text-[#717171] hover:bg-gray-50'
        }`}
        aria-label="Grid view"
      >
        <LayoutGrid className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => onChange('list')}
        className={`h-[40px] ${stretch ? 'flex-1 sm:flex-none sm:w-[40px]' : 'w-[40px]'} flex items-center justify-center transition-colors ${
          value === 'list'
            ? 'bg-primary text-white'
            : 'bg-white text-[#717171] hover:bg-gray-50'
        }`}
        aria-label="List view"
      >
        <List className="w-4 h-4" />
      </button>
    </div>
  );
}
