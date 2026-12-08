import { Activity, Clock, ScrollText, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { StatCard } from '@/common/components/ui/StatCard';
import type { AuditLogStats } from '@/common/redux/auditLogApi';

// The figures the cards read. The dataspace activity's stats carry the same
// fields, so its Audit page shows these cards too; without `most_active` there
// is no "Most active" card.
export type StatCardFigures = Pick<
  AuditLogStats,
  'total_logs' | 'today' | 'last_7_days'
> &
  Partial<Pick<AuditLogStats, 'most_active'>>;

interface AuditStatCardsProps {
  /** Undefined while loading, or when the stats could not be loaded. */
  stats: StatCardFigures | undefined;
  isLoading: boolean;
  /**
   * The stats request failed. RTK Query keeps the last good `data` while a
   * later request errors, so the numbers would still be on screen and no longer
   * match the filters. The cards give way to a message instead.
   */
  isError?: boolean;
}

// The cards at the top of the page: Total events, Today and Last 7 days for
// every role, and Most active for a team admin. The backend decides who gets
// Most active (it sends null to everyone else), so the page does not look at
// the viewer's role: a card is there when the stats carry the person.
export default function AuditStatCards({
  stats,
  isLoading,
  isError = false,
}: AuditStatCardsProps) {
  const { t, i18n } = useTranslation();
  const number = (value: number | undefined) =>
    value === undefined ? undefined : value.toLocaleString(i18n.language);

  if (isError) {
    return (
      <InlineAlert
        variant="error"
        message={t('auditTrailModule.stats.loadError')}
        data-testid="audit-trail-stats-error"
      />
    );
  }

  const mostActive = stats?.most_active;
  // Three cards fill the row as thirds, four as quarters, so a missing Most
  // active card never leaves a gap at the end of the row.
  const columns = mostActive
    ? 'grid-cols-2 lg:grid-cols-4'
    : 'grid-cols-1 sm:grid-cols-3';

  return (
    <div
      className={`grid gap-4 ${columns}`}
      data-testid="audit-trail-stat-cards"
    >
      <StatCard
        variant="hero"
        label={t('auditTrailModule.stats.totalEvents')}
        value={number(stats?.total_logs)}
        loading={isLoading}
        icon={ScrollText}
        accent="bg-primary/10 text-primary"
      />
      <StatCard
        variant="hero"
        label={t('auditTrailModule.stats.today')}
        value={number(stats?.today)}
        loading={isLoading}
        icon={Activity}
        accent="bg-blue-50 text-blue-600"
      />
      <StatCard
        variant="hero"
        label={t('auditTrailModule.stats.last7Days')}
        value={number(stats?.last_7_days)}
        loading={isLoading}
        icon={Clock}
        accent="bg-amber-50 text-amber-600"
      />
      {mostActive && (
        <StatCard
          variant="hero"
          label={t('auditTrailModule.stats.mostActive')}
          // Never the user id: a person Keycloak does not know is worded.
          value={mostActive.name || t('auditTrailModule.stats.unknownPerson')}
          icon={Users}
          accent="bg-emerald-50 text-emerald-600"
        />
      )}
    </div>
  );
}
