import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FilterSection } from '@/common/components/ui/FilterPanel';
import { Status } from '@/common/components/ui/Status';
import type { ApiPublicationStatus, ReviewHistoryArgs } from './interface';

// What the two review screens share (team-reviews/history/ and
// pending-approvals/history/): a "Waiting for review" tab with what the reviewer
// can decide, and a "History" tab with what is no longer waiting, filterable
// by status. Which statuses each stage has, how a status reads, and each
// tab's filter, search and page state.

export type ReviewStage = 'team' | 'organization';

export type ReviewTab = 'waiting' | 'history';

// 'all' lists every status of the history; anything else is one status.
export type HistoryFilter = ApiPublicationStatus | 'all';

interface StageStatuses {
  // What is waiting for the reviewer: the Waiting tab.
  pending: ApiPublicationStatus;
  // History filters offered whatever their count.
  always: ApiPublicationStatus[];
  // History filters offered only while some publication is in them, so a
  // status most reviewers never see doesn't crowd the list.
  whenPresent: ApiPublicationStatus[];
  // The translation prefix for the stage's own words.
  prefix: string;
}

export const STAGE_STATUSES: Record<ReviewStage, StageStatuses> = {
  team: {
    pending: 'pending_team_review',
    always: ['changes_requested', 'pending_approval', 'approved', 'rejected'],
    whenPresent: ['dataspace_refused', 'withdrawn', 'revoked'],
    prefix: 'dataspace.teamApprovals',
  },
  organization: {
    pending: 'pending_approval',
    // The organization approves, asks for changes or rejects; a publication
    // it sent back can be back in team review once resubmitted, or withdrawn.
    always: ['approved', 'changes_requested', 'rejected'],
    whenPresent: [
      'dataspace_refused',
      'revoked',
      'pending_team_review',
      'withdrawn',
    ],
    prefix: 'dataspace.approvals',
  },
};

// The shared Status pill for each publication status. At the team stage
// pending_approval means "approved by the team", which is done as far as the
// team is concerned, so it reads differently there.
const STATUS_PILL: Record<ApiPublicationStatus, string> = {
  draft: 'draft',
  pending_team_review: 'pending',
  changes_requested: 'deprecated',
  pending_approval: 'pending',
  approved: 'approved',
  dataspace_refused: 'refused',
  rejected: 'denied',
  revoked: 'revoked',
  withdrawn: 'cancelled',
};

export function useStatusLabel(stage: ReviewStage) {
  const { t } = useTranslation();
  return (status: ApiPublicationStatus) =>
    t(`${STAGE_STATUSES[stage].prefix}.status.${status}`);
}

interface HistoryStatusProps {
  stage: ReviewStage;
  status: ApiPublicationStatus;
}

export function HistoryStatus({ stage, status }: HistoryStatusProps) {
  const label = useStatusLabel(stage);
  const pill =
    stage === 'team' && status === 'pending_approval'
      ? 'verified'
      : STATUS_PILL[status];
  return <Status status={pill} label={label(status)} />;
}

// The History tab opens on every status, and clearing the filter comes back
// to it.
export const DEFAULT_HISTORY_FILTER: HistoryFilter = 'all';

// Which tab is open, and each tab's own page; the History tab also has its
// filter and search. Changing the filter or the search goes back to the
// first page. The screen opens on the Waiting tab.
export function useReviewTabsState(stage: ReviewStage) {
  const pending = STAGE_STATUSES[stage].pending;
  const [tab, setTab] = useState<ReviewTab>('waiting');
  const [waitingPage, setWaitingPage] = useState(1);
  const [filter, setFilterState] = useState<HistoryFilter>(
    DEFAULT_HISTORY_FILTER
  );
  const [search, setSearchState] = useState('');
  const [historyPage, setHistoryPage] = useState(1);

  const setFilter = (next: HistoryFilter) => {
    setFilterState(next);
    setHistoryPage(1);
  };
  const setSearch = (next: string) => {
    setSearchState(next);
    setHistoryPage(1);
  };

  const trimmed = search.trim();
  const waitingArgs: ReviewHistoryArgs = { status: pending, page: waitingPage };
  const historyArgs: ReviewHistoryArgs = {
    decided: true,
    status: filter === 'all' ? undefined : filter,
    search: trimmed || undefined,
    page: historyPage,
  };

  return {
    tab,
    setTab,
    waiting: { page: waitingPage, setPage: setWaitingPage, args: waitingArgs },
    history: {
      filter,
      setFilter,
      search,
      hasSearch: trimmed.length > 0,
      setSearch,
      page: historyPage,
      setPage: setHistoryPage,
      args: historyArgs,
    },
  };
}

// Takes the page the backend served as the page shown: it serves the last
// page for one past the end, which a decision on the last row of the last
// page leads to.
export function useServedPage(
  servedPage: number | undefined,
  page: number,
  setPage: (page: number) => void
) {
  useEffect(() => {
    if (servedPage !== undefined && servedPage !== page) setPage(servedPage);
  }, [servedPage, page, setPage]);
}

// The FilterPanel section for the History tab's statuses, with counts for the
// current search. Every status the backend counted rows in has a filter, so
// "All" is always the sum of the filters shown. Undefined counts mean the
// current search hasn't answered yet (or failed): no counts are shown then,
// rather than the previous search's.
export function useStatusFilterSection(
  stage: ReviewStage,
  filter: HistoryFilter,
  onChange: (filter: HistoryFilter) => void,
  counts: Partial<Record<ApiPublicationStatus, number>> | undefined
): FilterSection {
  const { t } = useTranslation();
  const label = useStatusLabel(stage);
  const { pending, always, whenPresent } = STAGE_STATUSES[stage];
  const known = counts !== undefined;
  const countOf = (status: ApiPublicationStatus) => counts?.[status] ?? 0;
  const counted = (Object.keys(counts ?? {}) as ApiPublicationStatus[]).filter(
    (status) => status !== pending && countOf(status) > 0
  );
  const statuses = [
    ...always,
    ...whenPresent.filter((s) => countOf(s) > 0 || s === filter),
    // A status the backend counted that no list above names.
    ...counted.filter((s) => !always.includes(s) && !whenPresent.includes(s)),
  ];
  const total = statuses.reduce((sum, status) => sum + countOf(status), 0);

  return {
    type: 'radio-list',
    label: t('dataspace.review.history.statusFilterLabel'),
    value: filter,
    onChange: (value) => onChange(value as HistoryFilter),
    options: [
      {
        value: 'all',
        label: t('dataspace.review.history.allStatuses'),
        count: known ? total : undefined,
      },
      ...statuses.map((status) => ({
        value: status,
        label: label(status),
        count: known ? countOf(status) : undefined,
      })),
    ],
  };
}

// The empty state's wording for a tab and filter, under the stage's own keys
// ("Nothing waiting", "No approved publications yet", …). A filter with no
// wording of its own gets the generic one, never a raw key.
export function useEmptyState(
  stage: ReviewStage,
  tab: ReviewTab,
  filter: HistoryFilter
) {
  const { t, i18n } = useTranslation();
  const { prefix } = STAGE_STATUSES[stage];
  const base =
    tab === 'waiting'
      ? `${prefix}.emptyState`
      : `${prefix}.emptyByStatus.${filter}`;
  if (i18n.exists(`${base}.title`)) {
    return {
      title: t(`${base}.title`),
      description: t(`${base}.description`),
    };
  }
  return {
    title: t('dataspace.review.history.emptyFilter.title'),
    description: t('dataspace.review.history.emptyFilter.description'),
  };
}
