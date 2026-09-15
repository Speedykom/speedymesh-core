import { useId } from 'react';
import { Info } from 'lucide-react';
import { Tooltip } from 'react-tooltip';

interface InfoTooltipProps {
  content: string;
  className?: string;
}

export default function InfoTooltip({
  content,
  className = '',
}: InfoTooltipProps) {
  const id = useId();

  return (
    <span className="inline-flex items-center">
      <Info
        data-tooltip-id={id}
        data-tooltip-content={content}
        tabIndex={0}
        role="button"
        aria-label={content}
        className={`w-3.5 h-3.5 text-gray-400 hover:text-gray-600 cursor-help focus:outline-none focus:text-gray-600 ${className}`}
      />
      <Tooltip
        id={id}
        place="top"
        className="!rounded-lg !bg-gray-900 !opacity-100 z-[10002]"
        style={{
          maxWidth: 260,
          whiteSpace: 'normal',
          wordBreak: 'break-word',
          fontSize: 12.5,
          lineHeight: '18px',
          padding: '8px 12px',
        }}
      />
    </span>
  );
}
