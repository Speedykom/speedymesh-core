import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type {
  ApiApprovalHistoryRow,
  ApiPendingPublication,
  ApiReviewHistoryPage,
  ApiTeamReviewHistoryRow,
  ApiTeamReviewPublication,
  DecideApprovalRequest,
  DecideTeamReviewRequest,
  PendingApprovalItem,
  ReviewHistoryArgs,
  ReviewHistoryPage,
  TeamReviewItem,
} from './interface';
import {
  toHistoryPage,
  toPendingApprovalItem,
  toTeamReviewItem,
} from './mappers';
import { shouldRefreshAfterDecision } from './review-errors';

// A decision moves a publication between the team queue, the organization
// queue and the drafter's own list, so it refreshes all three. The drafter's
// list has no query here yet; the one that lists it provides
// 'DataspacePublications' and is refreshed by a decision for free.
const REVIEW_TAGS = [
  'TeamReviews',
  'PendingApprovals',
  'DataspacePublications',
] as const;

export const REVIEW_HISTORY_PAGE_SIZE = 20;

// Only the filters that are set go on the query string.
function historyParams({
  decided,
  status,
  search,
  page,
  pageSize,
}: ReviewHistoryArgs) {
  const params: Record<string, string | number> = {
    page_size: pageSize ?? REVIEW_HISTORY_PAGE_SIZE,
  };
  if (decided) params.decided = 'true';
  if (status) params.status = status;
  if (search) params.search = search;
  if (page && page > 1) params.page = page;
  return params;
}

export const dataspaceApprovalsApi = createApi({
  reducerPath: 'dataspaceApprovalsApi',
  baseQuery,
  tagTypes: [...REVIEW_TAGS],
  endpoints: (builder) => ({
    teamReviews: builder.query<TeamReviewItem[], void>({
      query: () => '/dataspace-approvals/team-reviews/',
      transformResponse: (rows: ApiTeamReviewPublication[]) =>
        rows.map(toTeamReviewItem),
      providesTags: ['TeamReviews'],
    }),
    // The team queue and what the team has decided, filtered by status. It
    // provides the queue's tag, so a decision moves its row to its new
    // status without a reload.
    teamReviewHistory: builder.query<
      ReviewHistoryPage<TeamReviewItem>,
      ReviewHistoryArgs
    >({
      query: (args) => ({
        url: '/dataspace-approvals/team-reviews/history/',
        params: historyParams(args),
      }),
      transformResponse: (
        page: ApiReviewHistoryPage<ApiTeamReviewHistoryRow>
      ) => toHistoryPage(page, toTeamReviewItem),
      providesTags: ['TeamReviews'],
    }),
    decideTeamReview: builder.mutation<void, DecideTeamReviewRequest>({
      query: ({ id, decision, reason, comment, revision }) => ({
        url: `/dataspace-approvals/team-reviews/${id}/decide/`,
        method: 'POST',
        body: {
          decision,
          reason: reason ?? '',
          comment: comment ?? '',
          revision,
        },
      }),
      // Never optimistic: the queues change only once the backend has
      // recorded the decision, or has said the row is out of date.
      invalidatesTags: (_result, error) =>
        shouldRefreshAfterDecision(error) ? [...REVIEW_TAGS] : [],
    }),
    pendingApprovals: builder.query<PendingApprovalItem[], void>({
      query: () => '/dataspace-approvals/pending-approvals/',
      transformResponse: (rows: ApiPendingPublication[]) =>
        rows.map(toPendingApprovalItem),
      providesTags: ['PendingApprovals'],
    }),
    approvalHistory: builder.query<
      ReviewHistoryPage<PendingApprovalItem>,
      ReviewHistoryArgs
    >({
      query: (args) => ({
        url: '/dataspace-approvals/pending-approvals/history/',
        params: historyParams(args),
      }),
      transformResponse: (page: ApiReviewHistoryPage<ApiApprovalHistoryRow>) =>
        toHistoryPage(page, toPendingApprovalItem),
      providesTags: ['PendingApprovals'],
    }),
    decideApproval: builder.mutation<void, DecideApprovalRequest>({
      query: ({ id, decision, reason, revision }) => ({
        url: `/dataspace-approvals/pending-approvals/${id}/decide/`,
        method: 'POST',
        body: { decision, reason: reason ?? '', revision },
      }),
      invalidatesTags: (_result, error) =>
        shouldRefreshAfterDecision(error) ? [...REVIEW_TAGS] : [],
    }),
  }),
});

export const {
  useTeamReviewsQuery,
  useLazyTeamReviewsQuery,
  useTeamReviewHistoryQuery,
  useDecideTeamReviewMutation,
  usePendingApprovalsQuery,
  useLazyPendingApprovalsQuery,
  useApprovalHistoryQuery,
  useDecideApprovalMutation,
} = dataspaceApprovalsApi;
