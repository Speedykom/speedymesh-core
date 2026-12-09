import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollText } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { ExportCsvButton } from '@/common/components/ui/ExportCsvButton';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { SearchInput } from '@/common/components/ui/SearchInput';
import AuditStatCards from '@/modules/audit-trail/AuditStatCards';
import { DataspaceActivityFeed } from '../components/DataspaceActivityFeed';
import {
  useGetActivityStatsQuery,
  useLazyExportActivityQuery,
} from '../dataspace-api';
import { useDataspaceRoles } from '../hooks';
import { seesOrganizationActivity } from '../roles';
import {
  ACTIVITY_GROUP_KEYS,
  ACTIVITY_PERIODS,
  activityTypesNamedBy,
  sinceForPeriod,
  typesForGroups,
  type ActivityFilters,
  type ActivityGroup,
  type ActivityPeriod,
} from '../activity';

// The viewer's dataspace activity: their organization's, or their teams'.
// Laid out as the audit trail: its figures, a search beside the filters, and
// the events by day, a page at a time. The figures, the list and the CSV are
// all asked for with the same filters, so they always match.
export default function AuditView() {
  const { t, i18n } = useTranslation();
  const organizationWide = seesOrganizationActivity(useDataspaceRoles());
  const groupOptions = ACTIVITY_GROUP_KEYS.filter(
    (group) => organizationWide || group !== 'roles'
  );
  const [groups, setGroups] = useState<ActivityGroup[]>([]);
  const [period, setPeriod] = useState<{
    value: ActivityPeriod;
    since?: string;
  }>({ value: 'all' });
  const [search, setSearch] = useState('');

  const filters = useMemo<ActivityFilters>(
    () => {
      const text = search.trim();
      return {
        types: typesForGroups(groups),
        since: period.since,
        ...(text
          ? { search: text, searchTypes: activityTypesNamedBy(text, t) }
          : {}),
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t changes with the language
    [groups, period.since, search, i18n.language]
  );
  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
  } = useGetActivityStatsQuery(filters);
  const [exportCsv, { isFetching: exporting }] = useLazyExportActivityQuery();

  const changePeriod = (value: ActivityPeriod) =>
    setPeriod({ value, since: sinceForPeriod(value) });
  const clear = () => {
    setGroups([]);
    setPeriod({ value: 'all' });
  };
  const activeCount = (groups.length > 0 ? 1 : 0) + (period.since ? 1 : 0);
  const searching = search.trim() !== '';

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.audit.title')}
        subtitle={
          organizationWide
            ? t('dataspace.audit.subtitle')
            : t('dataspace.audit.subtitleTeams')
        }
        action={
          <ExportCsvButton
            download={() => exportCsv(filters).unwrap()}
            isLoading={exporting}
            filePrefix="dataspace-activity"
            label={t('dataspace.audit.exportCsv')}
            errorLabel={t('dataspace.audit.exportError')}
            cutLabel={(cut) =>
              t('dataspace.audit.exportCut', {
                limit: cut.limit.toLocaleString(i18n.language),
                total: cut.total.toLocaleString(i18n.language),
              })
            }
          />
        }
        className="mb-0"
      />

      <AuditStatCards
        stats={stats}
        isLoading={statsLoading}
        isError={statsError}
      />

      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('dataspace.audit.searchPlaceholder')}
        />
        <FilterPanel
          className="w-auto"
          label={t('dataspace.audit.filtersLabel')}
          clearLabel={t('dataspace.audit.clearAll')}
          activeCount={activeCount}
          onClear={clear}
          sections={[
            {
              type: 'chip-group-multi',
              label: t('dataspace.audit.eventTypeLabel'),
              value: groups,
              onChange: (v) => setGroups(v as ActivityGroup[]),
              options: groupOptions.map((group) => ({
                value: group,
                label: t(`dataspace.audit.groups.${group}`),
              })),
            },
            {
              type: 'radio-list',
              label: t('dataspace.audit.periodLabel'),
              value: period.value,
              onChange: (v) => changePeriod(v as ActivityPeriod),
              options: ACTIVITY_PERIODS.map((value) => ({
                value,
                label: t(`dataspace.audit.periods.${value}`),
              })),
            },
          ]}
        />
      </div>

      <DataspaceActivityFeed
        filters={filters}
        emptyState={
          <EmptyState
            icon={ScrollText}
            title={
              searching
                ? t('dataspace.audit.noEventsMatchSearch', {
                    search: search.trim(),
                  })
                : activeCount > 0
                  ? t('dataspace.audit.noEventsMatchFilter')
                  : t('dataspace.audit.noActivity')
            }
            description={
              searching || activeCount > 0
                ? t('dataspace.audit.tryAdjusting')
                : organizationWide
                  ? t('dataspace.audit.emptyDescription')
                  : t('dataspace.audit.emptyDescriptionTeams')
            }
          />
        }
      />
    </div>
  );
}
