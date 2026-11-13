import React from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import EntityTable, { type Column } from '@/common/components/ui/EntityTable';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import Pagination, {
  DEFAULT_PAGE_SIZE,
} from '@/common/components/ui/Pagination';
import { SearchInput } from '@/common/components/ui/SearchInput';
import {
  useGetAuditLogsQuery,
  type AuditLogRow,
} from '@/common/redux/auditLogApi';

// Only the template placeholders this page's current event-type messages
// actually use — never spread the row's params into t() as they are, since an
// i18next reserved option name (lng, count, context, defaultValue, ...) among
// them could otherwise silently change how the message resolves. The backend
// already sends only these (AuditLogListSerializer); this is the second guard.
const EVENT_MESSAGE_PLACEHOLDER_KEYS = [
  'teamName',
  'organizationName',
  'invitedEmail',
  'invitedRole',
];

function pickMessagePlaceholders(params: Record<string, unknown> | undefined) {
  const picked: Record<string, unknown> = {};
  for (const key of EVENT_MESSAGE_PLACEHOLDER_KEYS) {
    if (params && key in params) picked[key] = params[key];
  }
  return picked;
}

// Words that stay in capitals when an event code is turned into a name.
const EVENT_NAME_ACRONYMS = new Set(['mcp']);

// The last resort for an event with no message and no title: the code read as
// words, so "ACCESS_REQUEST_APPROVED" shows as "Access request approved".
function eventCodeToWords(eventType: string) {
  const words = eventType
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((word) => (EVENT_NAME_ACRONYMS.has(word) ? word.toUpperCase() : word));
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function AuditTrailPage() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');

  const { data, isLoading, isError } = useGetAuditLogsQuery({
    page,
    page_size: DEFAULT_PAGE_SIZE,
    search: search || undefined,
  });

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const columns: Column<AuditLogRow>[] = [
    {
      key: 'timestamp',
      header: t('auditTrailModule.columns.timestamp', 'Time'),
      render: (row) => new Date(row.timestamp).toLocaleString(),
    },
    {
      key: 'event_type',
      header: t('auditTrailModule.columns.event', 'Event'),
      render: (row) => {
        // Not every event has a message yet. The app's missing-key handler
        // (src/i18n.ts) ignores a default value and shows the key or a
        // "missing" marker, so ask first. In order: this page's message, then
        // the dashboard's title for the event (English and French), then the
        // event code read as words.
        const messageKey = `auditTrailModule.eventType.${row.event_type}`;
        if (i18n.exists(messageKey)) {
          return t(messageKey, pickMessagePlaceholders(row.message_params));
        }
        const titleKey = `homeDashboard.eventType.${row.event_type}`;
        if (i18n.exists(titleKey)) return t(titleKey);
        return eventCodeToWords(row.event_type);
      },
      mobilePrimary: true,
    },
    {
      key: 'resource_type',
      header: t('auditTrailModule.columns.resource', 'Resource'),
      render: (row) => row.resource_type,
    },
  ];

  const rows = data?.results ?? [];

  return (
    <Layout>
      <TopBar />
      <div>
        <h1>{t('auditTrailModule.title')}</h1>
        <SearchInput
          value={search}
          onChange={handleSearchChange}
          placeholder={t(
            'auditTrailModule.searchPlaceholder',
            'Search audit events'
          )}
        />
        <FilterPanel
          sections={[]}
          activeCount={0}
          onClear={() => {}}
          label={t('auditTrailModule.filters', 'Filters')}
          clearLabel={t('auditTrailModule.clearFilters', 'Clear')}
        />
        <EntityTable<AuditLogRow>
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          isLoading={isLoading}
          emptyState={
            // A refused or failed request has no rows either, and must not read
            // as "no events match your filters".
            isError ? (
              <div data-testid="audit-trail-error-state">
                <EmptyState
                  icon={AlertTriangle}
                  title={t(
                    'auditTrailModule.loadError',
                    'We could not load the events.'
                  )}
                />
              </div>
            ) : (
              <div data-testid="audit-trail-empty-state">
                <EmptyState
                  icon={Inbox}
                  title={t('auditTrailModule.noEvents')}
                />
              </div>
            )
          }
          footer={
            <Pagination
              currentPage={page}
              totalItems={data?.count ?? 0}
              pageSize={DEFAULT_PAGE_SIZE}
              onPageChange={setPage}
            />
          }
        />
      </div>
    </Layout>
  );
}
