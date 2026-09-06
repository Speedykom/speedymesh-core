import { useMemo, useState, type ReactNode } from 'react';
import { toast } from 'react-toastify';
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
import Tabs from '@/common/components/ui/Tabs';
import Button from '@/common/components/ui/Button';
import { SearchInput } from '@/common/components/ui/SearchInput';
import {
  ActivityFeed,
  type ActivityFeedItem,
} from '@/common/components/ui/ActivityFeed';
import { useAudit, useDataspaceTabs } from '../hooks';
import type { AuditEvent, AuditEventType } from '../interface';

const FILTERS: { key: AuditEventType; label: string }[] = [
  { key: 'CATALOGUE_VIEWED', label: 'Views' },
  { key: 'TRANSFER_REQUESTED', label: 'Requests' },
  { key: 'POLICY_CHECK_PASSED', label: 'Policy pass' },
  { key: 'POLICY_CHECK_FAILED', label: 'Policy fail' },
  { key: 'PUBLICATION_APPROVED', label: 'Approvals' },
  { key: 'PUBLICATION_REJECTED', label: 'Rejections' },
  { key: 'PUBLICATION_DATASPACE_REFUSED', label: 'Refused by dataspace' },
  { key: 'PUBLICATION_REVOKED', label: 'Revocations' },
  { key: 'AGREEMENT_SIGNED', label: 'Agreements signed' },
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

const AUDIT_EVENT_LABELS: Record<AuditEventType, string> = {
  CATALOGUE_VIEWED: 'Catalogue asset viewed',
  TRANSFER_REQUESTED: 'Transfer requested',
  POLICY_CHECK_PASSED: 'Policy check passed',
  POLICY_CHECK_FAILED: 'Policy check failed',
  PUBLICATION_APPROVED: 'Publication approved',
  PUBLICATION_REJECTED: 'Publication rejected',
  PUBLICATION_DATASPACE_REFUSED: 'Refused by dataspace',
  PUBLICATION_REVOKED: 'Publication revoked',
  AGREEMENT_SIGNED: 'Agreement signed',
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
  const { data, isLoading } = useAudit();
  const dsTabs = useDataspaceTabs();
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
        title="Audit"
        subtitle="Chronological log of every dataspace event across your shared assets and outgoing requests."
        action={
          <Button
            variant="neutral"
            size="md"
            icon={Download}
            onClick={() =>
              toast.info('CSV export prepared. Download would start here.')
            }
          >
            Export CSV
          </Button>
        }
        className="mb-0"
      />
      {dsTabs && <Tabs {...dsTabs} className="mb-0" />}

      {/* Toolbar: search + filter */}
      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search events…"
          className="flex-1"
        />
        <FilterPanel
          label="Filters"
          clearLabel="Clear all"
          activeCount={types.length}
          onClear={() => setTypes([])}
          sections={[
            {
              type: 'chip-group-multi',
              label: 'Event type',
              value: types,
              onChange: (v) => setTypes(v as AuditEventType[]),
              options: FILTERS.map((f) => ({
                value: f.key,
                label: f.label,
                count: filterCounts[f.key],
              })),
            },
          ]}
        />
      </div>

      {!isLoading && filtered.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title={
            hasActiveQuery
              ? search
                ? `No events match "${search}".`
                : 'No events match this filter.'
              : 'No activity yet'
          }
          description={
            hasActiveQuery
              ? 'Try adjusting your search or filter criteria.'
              : 'Events will appear here as other organizations interact with your shared assets and you send requests of your own.'
          }
        />
      ) : (
        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
          <ActivityFeed
            activities={toActivityFeedItems(filtered)}
            isLoading={isLoading}
            noActivityLabel="No activity yet"
            eventLabel={(type) =>
              AUDIT_EVENT_LABELS[type as AuditEventType] ??
              type.replace(/_/g, ' ')
            }
            eventMeta={DATASPACE_EVENT_META}
          />
        </div>
      )}
    </div>
  );
}
