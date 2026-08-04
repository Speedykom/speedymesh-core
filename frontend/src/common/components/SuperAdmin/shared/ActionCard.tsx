import { useState } from 'react';

interface ActionCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  color: string;
  onClick: () => void;
}

export function ActionCard({
  icon,
  title,
  description,
  color,
  onClick,
}: ActionCardProps) {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="flex-1 flex items-center gap-3 p-3 rounded-lg border transition-colors text-left"
      style={{
        borderColor: hovered ? color : '#e5e7eb',
        backgroundColor: hovered ? `${color}0d` : 'transparent',
      }}
    >
      <div
        className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: `${color}1a` }}
      >
        <span style={{ color }}>{icon}</span>
      </div>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-gray-700 leading-tight">
          {title}
        </p>
        <p className="text-[11.5px] text-gray-400 mt-0.5 leading-tight">
          {description}
        </p>
      </div>
    </button>
  );
}
