import { ArrowLeft } from 'lucide-react';

interface BackButtonProps {
  label: string;
  onClick: () => void;
  className?: string;
}

export function BackButton({
  label,
  onClick,
  className = '',
}: BackButtonProps) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-2 text-[16px] leading-6 text-[#56A09A] hover:text-[#4a908a] transition-colors w-fit ${className}`}
    >
      <ArrowLeft className="w-4 h-4" />
      {label}
    </button>
  );
}
