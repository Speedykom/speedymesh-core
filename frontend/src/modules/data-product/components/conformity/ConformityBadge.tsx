import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { Status } from '@/common/components/ui/Status';
import type { Conformity } from '../../interface';

interface ConformityBadgeProps {
  conformity?: Conformity | null;
  /** Opens the checklist; without it the badge only names the level. */
  onClick?: () => void;
  expanded?: boolean;
}

/** "DHIS2 · Conformant" when every check passed, else "DHIS2 source". */
export function ConformityBadge({
  conformity,
  onClick,
  expanded,
}: ConformityBadgeProps) {
  const { t } = useTranslation();
  if (!conformity?.standard) return null;
  const label = t(`conformity.badge.${conformity.level}`, {
    standard: t(`conformity.standard.${conformity.standard}`),
  });
  const badge = (
    <Status
      status={conformity.level === 'conformant' ? 'success' : 'unknown'}
      label={label}
      icon={<ShieldCheck className="w-3 h-3" />}
    />
  );
  if (!onClick) {
    return (
      <span title={t(`conformity.badge.${conformity.level}Hint`)}>{badge}</span>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      data-testid="conformity-badge"
    >
      {badge}
    </button>
  );
}
