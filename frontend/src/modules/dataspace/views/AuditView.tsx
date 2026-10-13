import { useMemo, useState, type ReactNode } from 'react';
import { reportGlobalInfo } from '@/common/utils/globalNotificationStore';
import { useTranslation } from 'react-i18next';
import {
  Download,
  ScrollText,
  Eye,
  Shield,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Ban,
  FileSignature,
} from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import Button from '@/common/components/ui/Button';
import { SearchInput } from '@/common/components/ui/SearchInput';
import {
  ActivityFeed,
  type ActivityFeedItem,
} from '@/common/components/ui/ActivityFeed';
import { useAudit } from '../hooks';
import type { AuditEvent, AuditEventType } from '../interface';

// Labels are translation-key suffixes under dataspace.audit.filters — resolved
// with t() at render time, since this constant lives outside the component.
const FILTERS: { key: AuditEventType; labelKey: string }[] = [
  { key: 'CATALOGUE_VIEWED', labelKey: 'views' },
  { key: 'TRANSFER_REQUESTED', labelKey: 'requests' },
  { key: 'POLICY_CHECK_PASSED', labelKey: 'policyPass' },
  { key: 'POLICY_CHECK_FAILED', labelKey: 'policyFail' },
  { key: 'PUBLICATION_APPROVED', labelKey: 'approvals' },
  { key: 'PUBLICATION_REJECTED', labelKey: 'rejections' },
  { key: 'PUBLICATION_DATASPACE_REFUSED', labelKey: 'refusedByDataspace' },
  { key: 'PUBLICATION_REVOKED', labelKey: 'revocations' },
  { key: 'AGREEMENT_SIGNED', labelKey: 'agreementsSigned' },
];

// Matches the shared ActivityFeed's eventMeta shape (frontend/src/common/components/ui/ActivityFeed.tsx)
// so this feed reads like every other one in the app instead of its own bespoke timeline.
const DATASPACE_EVENT_META: Record<
  AuditEventType,
  { color: string; icon: ReactNode }
> = {
  CATALOGUE_VIEWED: { color: '#2563eb', icon: <Eye size={20} /> },
  TRANSFER_REQUESTED: {
    color: 'rgb(var(--color-primary))',
    icon: <Download size={20} />,
  },
  POLICY_CHECK_PASSED: { color: '#059669', icon: <Shield size={20} /> },
  POLICY_CHECK_FAILED: { color: '#dc2626', icon: <ShieldAlert size={20} /> },
  PUBLICATION_APPROVED: { color: '#059669', icon: <CheckCircle2 size={20} /> },
  PUBLICATION_REJECTED: { color: '#dc2626', icon: <XCircle size={20} /> },
  PUBLICATION_DATASPACE_REFUSED: {
    color: '#ea580c',
    icon: <ShieldAlert size={20} />,
  },
  PUBLICATION_REVOKED: { color: '#dc2626', icon: <Ban size={20} /> },
  AGREEMENT_SIGNED: { color: '#9333ea', icon: <FileSignature size={20} /> },
};

// Translation-key suffixes under dataspace.audit.eventLabels, same reason as FILTERS.
const AUDIT_EVENT_LABEL_KEYS: Record<AuditEventType, string> = {
  CATALOGUE_VIEWED: 'catalogueViewed',
  TRANSFER_REQUESTED: 'transferRequested',
  POLICY_CHECK_PASSED: 'policyCheckPassed',
  POLICY_CHECK_FAILED: 'policyCheckFailed',
  PUBLICATION_APPROVED: 'publicationApproved',
  PUBLICATION_REJECTED: 'publicationRejected',
  PUBLICATION_DATASPACE_REFUSED: 'publicationDataspaceRefused',
  PUBLICATION_REVOKED: 'publicationRevoked',
  AGREEMENT_SIGNED: 'agreementSigned',
};

function toActivityFeedItems(events: AuditEvent[]): ActivityFeedItem[] {
  return events.map((e) => ({
    id: e.id,
    event_type: e.type,
    resource_name: e.detail,
    user_name: e.actorOrg,
    timestamp: e.timestamp,
  }));
}

function matchesSearch(e: AuditEvent, search: string) {
  if (!search) return true;
  const s = search.toLowerCase();
  return (
    e.actorOrg.toLowerCase().includes(s) ||
    (e.assetName?.toLowerCase().includes(s) ?? false) ||
    e.detail.toLowerCase().includes(s)
  );
}

function matchesFilter(e: AuditEvent, types: AuditEventType[]) {
  return types.length === 0 || types.includes(e.type);
}

export default function AuditView() {
  const { t } = useTranslation();
  const { data, isLoading } = useAudit();
  const [types, setTypes] = useState<AuditEventType[]>([]);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const list = data ?? [];
    return list.filter(
      (e) => matchesFilter(e, types) && matchesSearch(e, search)
    );
  }, [data, types, search]);

  // Counts reflect the current search term but not the currently selected
  // event-type filter, so every option shows how many results it would surface.
  const filterCounts = useMemo(() => {
    const searched = (data ?? []).filter((e) => matchesSearch(e, search));
    return Object.fromEntries(
      FILTERS.map((f) => [
        f.key,
        searched.filter((e) => e.type === f.key).length,
      ])
    ) as Record<AuditEventType, number>;
  }, [data, search]);

  const hasActiveQuery = !!search || types.length > 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.audit.title')}
        subtitle={t('dataspace.audit.subtitle')}
        className="mb-0"
      />

      {/* Toolbar: search, the main action and the filters, in one row (same as the data products page) */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('dataspace.audit.searchPlaceholder')}
        />
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 w-full sm:w-auto">
          <Button
            className="w-full sm:w-auto"
            variant="neutral"
            size="lg"
            icon={Download}
            onClick={() =>
              reportGlobalInfo(
                'dataspace-audit-export',
                t('dataspace.audit.exportToast')
              )
            }
          >
            {t('dataspace.audit.exportCsv')}
          </Button>
          <FilterPanel
            className="w-full sm:w-auto"
            label={t('dataspace.audit.filtersLabel')}
            clearLabel={t('dataspace.audit.clearAll')}
            activeCount={types.length}
            onClear={() => setTypes([])}
            sections={[
              {
                type: 'chip-group-multi',
                label: t('dataspace.audit.eventTypeLabel'),
                value: types,
                onChange: (v) => setTypes(v as AuditEventType[]),
                options: FILTERS.map((f) => ({
                  value: f.key,
                  label: t(`dataspace.audit.filters.${f.labelKey}`),
                  count: filterCounts[f.key],
                })),
              },
            ]}
          />
        </div>
      </div>

      {!isLoading && filtered.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title={
            hasActiveQuery
              ? search
                ? t('dataspace.audit.noEventsMatchSearch', { search })
                : t('dataspace.audit.noEventsMatchFilter')
              : t('dataspace.audit.noActivity')
          }
          description={
            hasActiveQuery
              ? t('dataspace.audit.tryAdjusting')
              : t('dataspace.audit.emptyDescription')
          }
        />
      ) : (
        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
          <ActivityFeed
            activities={toActivityFeedItems(filtered)}
            isLoading={isLoading}
            noActivityLabel={t('dataspace.audit.noActivity')}
            eventLabel={(type) =>
              t(
                `dataspace.audit.eventLabels.${AUDIT_EVENT_LABEL_KEYS[type as AuditEventType]}`
              ) ?? type.replace(/_/g, ' ')
            }
            eventMeta={DATASPACE_EVENT_META}
          />
        </div>
      )}
    </div>
  );
}
