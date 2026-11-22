import { useTranslation } from 'react-i18next';

import { FilterPanel } from '@/common/components/ui/FilterPanel';
import {
  AUDIT_CATEGORIES,
  DATE_RANGES,
  EMPTY_FILTERS,
  SEVERITIES,
  activeFilterCount,
  type AuditFilters,
  type DateRange,
  type Severity,
} from './filters';

// The labels of the date ranges, by the key under auditTrailModule.dateRange.
const DATE_RANGE_LABEL: Record<DateRange, string> = {
  all: 'all',
  today: 'today',
  '7d': 'last7Days',
  '30d': 'last30Days',
};

interface AuditFilterPanelProps {
  filters: AuditFilters;
  onChange: (filters: AuditFilters) => void;
  /** Events per category slug, from the stats. Undefined until they load. */
  categoryCounts?: Record<string, number>;
}

// The Filters button and its popover: date range, severity and event category
// (with how many events each holds). The search box is separate and is not
// touched by Clear.
export default function AuditFilterPanel({
  filters,
  onChange,
  categoryCounts,
}: AuditFilterPanelProps) {
  const { t } = useTranslation();

  return (
    <FilterPanel
      label={t('auditTrailModule.filters')}
      clearLabel={t('auditTrailModule.clearFilters')}
      activeCount={activeFilterCount(filters)}
      onClear={() => onChange({ ...EMPTY_FILTERS, search: filters.search })}
      sections={[
        {
          type: 'radio-list',
          label: t('auditTrailModule.filterSections.dateRange'),
          value: filters.dateRange,
          onChange: (value) =>
            onChange({ ...filters, dateRange: value as DateRange }),
          options: DATE_RANGES.map((range) => ({
            value: range,
            label: t(`auditTrailModule.dateRange.${DATE_RANGE_LABEL[range]}`),
          })),
        },
        {
          type: 'chip-group-multi',
          label: t('auditTrailModule.filterSections.severity'),
          value: filters.severities,
          onChange: (value) =>
            onChange({ ...filters, severities: value as Severity[] }),
          options: SEVERITIES.map((severity) => ({
            value: severity,
            label: t(`auditTrailModule.severity.${severity}`),
          })),
        },
        {
          type: 'chip-group-multi',
          label: t('auditTrailModule.filterSections.category'),
          value: filters.categories,
          onChange: (value) => onChange({ ...filters, categories: value }),
          options: AUDIT_CATEGORIES.map((category) => ({
            value: category,
            label: t(`auditTrailModule.categories.${category}`),
            count: categoryCounts?.[category],
          })),
        },
      ]}
    />
  );
}
