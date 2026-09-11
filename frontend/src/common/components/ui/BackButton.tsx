import { ArrowLeft } from 'lucide-react';
import Button from '@/common/components/ui/Button';

interface BackButtonProps {
  label: string;
  onClick: () => void;
  className?: string;
}

export function BackButton({ label, onClick, className }: BackButtonProps) {
  return (
    <Button
      variant="link"
      icon={ArrowLeft}
      onClick={onClick}
      className={`w-fit ${className ?? ''}`}
    >
      {label}
    </Button>
  );
}
