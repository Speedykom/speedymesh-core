import Button from '@/common/components/ui/Button';

interface ActionCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}

export function ActionCard({
  icon,
  title,
  description,
  onClick,
}: ActionCardProps) {
  return (
    <Button
      variant="outline"
      onClick={onClick}
      className="flex-1 justify-start gap-3 p-3 text-left whitespace-normal"
    >
      <div
        className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: 'rgb(var(--color-primary) / 0.1)' }}
      >
        <span style={{ color: 'rgb(var(--color-primary))' }}>{icon}</span>
      </div>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-gray-700 leading-tight">
          {title}
        </p>
        <p className="text-[11.5px] text-gray-400 mt-0.5 leading-tight">
          {description}
        </p>
      </div>
    </Button>
  );
}
