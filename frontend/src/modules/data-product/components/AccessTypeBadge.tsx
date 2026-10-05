import { Globe, Lock, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/common/utils/cn';
import { ACCESS_TYPES, parseAccessType } from '../utils/access-type';
import type { AccessType } from '../utils/access-type';

const ICONS: Record<AccessType, LucideIcon> = {
  public: Globe,
  teamonly: Users,
  private: Lock,
};

/**
 * A data product's access type (Public, Team Only or Private) as a small
 * badge. Shows nothing when the access type is missing or unknown.
 */
export default function AccessTypeBadge({
  accessType,
  className,
}: {
  accessType?: string | null;
  className?: string;
}) {
  const { t } = useTranslation();
  const type = parseAccessType(accessType);
  if (!type) return null;

  const Icon = ICONS[type];
  const label = t(ACCESS_TYPES[type].labelKey);
  return (
    <span
      data-testid="access-type-badge"
      title={label}
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        ACCESS_TYPES[type].badgeClass,
        className
      )}
    >
      <Icon className="h-3 w-3 flex-shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </span>
  );
}
