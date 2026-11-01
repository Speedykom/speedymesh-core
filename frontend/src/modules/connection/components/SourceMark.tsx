import {
  FileSpreadsheet,
  Globe,
  HeartPulse,
  Plug,
  Shield,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';

// A small icon tile per source type, so a DHIS2 connection and a file read
// differently at a glance. It uses the theme's primary tint, so it looks right
// on every deployment.
const ICONS: Record<string, LucideIcon> = {
  adhmat: Shield,
  dhis2: HeartPulse,
  fhir: Stethoscope,
  rest_api: Globe,
  web_file: FileSpreadsheet,
};

interface SourceMarkProps {
  type: string;
  size?: 'sm' | 'md';
}

export default function SourceMark({ type, size = 'md' }: SourceMarkProps) {
  const Icon = ICONS[type] ?? Plug;
  const box =
    size === 'sm' ? 'w-7 h-7 rounded-[7px]' : 'w-10 h-10 rounded-[10px]';
  const icon = size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  return (
    <span
      aria-hidden
      className={`${box} inline-flex flex-shrink-0 items-center justify-center bg-primary-50 text-primary`}
    >
      <Icon className={icon} />
    </span>
  );
}
