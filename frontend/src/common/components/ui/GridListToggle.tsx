import { LayoutGrid, List } from 'lucide-react';

interface GridListToggleProps {
  value: 'grid' | 'list';
  onChange: (value: 'grid' | 'list') => void;
}

export default function GridListToggle({
  value,
  onChange,
}: GridListToggleProps) {
  return (
    <div className="flex items-center border border-[#e5e7eb] rounded-[8px] overflow-hidden flex-shrink-0">
      <button
        type="button"
        onClick={() => onChange('grid')}
        className={`h-[40px] w-[40px] flex items-center justify-center transition-colors ${
          value === 'grid'
            ? 'bg-[#56a09a] text-white'
            : 'bg-white text-[#717171] hover:bg-gray-50'
        }`}
        aria-label="Grid view"
      >
        <LayoutGrid className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => onChange('list')}
        className={`h-[40px] w-[40px] flex items-center justify-center transition-colors ${
          value === 'list'
            ? 'bg-[#56a09a] text-white'
            : 'bg-white text-[#717171] hover:bg-gray-50'
        }`}
        aria-label="List view"
      >
        <List className="w-4 h-4" />
      </button>
    </div>
  );
}
