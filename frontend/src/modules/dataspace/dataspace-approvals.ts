import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type {
  ApiApprovalHistoryRow,
  ApiOrganizationReviewPreview,
  ApiPendingPublication,
  ApiReviewHistoryPage,
  ApiTeamReviewHistoryRow,
  ApiTeamReviewPreview,
  ApiTeamReviewPublication,
  DecideApprovalRequest,
  DecideTeamReviewRequest,
  PendingApprovalItem,
  ReviewDataStructure,
  ReviewHistoryArgs,
  ReviewHistoryPage,
  TeamReviewDataPreview,
  TeamReviewItem,
} from './interface';
import {
  toHistoryPage,
  toPendingApprovalItem,
  toReviewDataStructure,
  toTeamReviewDataPreview,
  toTeamReviewItem,
} from './mappers';
import { shouldRefreshAfterDecision } from './review-errors';
import { dataspaceApi } from './dataspace-api';

// A decision moves a publication between the team queue, the organization
// queue and the drafter's own list, so it refreshes all three: the two queues
// here, and My shares in dataspaceApi (refreshMyShares).
const REVIEW_TAGS = ['TeamReviews', 'PendingApprovals'] as const;

// Same rule as the queues: never optimistic, so only once the backend
// recorded the decision, or said the row is out of date.
async function refreshMyShares(
  _arg: unknown,
  {
    dispatch,
    queryFulfilled,
  }: {
    dispatch: (action: unknown) => unknown;
    queryFulfilled: Promise<unknown>;
  }
) {
  try {
    await queryFulfilled;
  } catch (failure) {
    if (!shouldRefreshAfterDecision((failure as { error?: unknown }).error)) {
      return;
    }
  }
  // An approval makes it live, a rejection frees its product.
  dispatch(
    dataspaceApi.util.invalidateTags(['Publication', 'PublishableProduct'])
  );
}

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
    // Fetched when a reviewer opens a publication; no tags, since the modal
    // closes once the publication leaves the queue.
    teamReviewPreview: builder.query<TeamReviewDataPreview, number>({
      query: (id) => `/dataspace-approvals/team-reviews/${id}/preview/`,
      transformResponse: (preview: ApiTeamReviewPreview) =>
        toTeamReviewDataPreview(preview),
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
      onQueryStarted: refreshMyShares,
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
    pendingApprovalPreview: builder.query<ReviewDataStructure, number>({
      query: (id) => `/dataspace-approvals/pending-approvals/${id}/preview/`,
      transformResponse: (preview: ApiOrganizationReviewPreview) =>
        toReviewDataStructure(preview),
    }),
    decideApproval: builder.mutation<void, DecideApprovalRequest>({
      query: ({ id, decision, reason, revision }) => ({
        url: `/dataspace-approvals/pending-approvals/${id}/decide/`,
        method: 'POST',
        body: { decision, reason: reason ?? '', revision },
      }),
      invalidatesTags: (_result, error) =>
        shouldRefreshAfterDecision(error) ? [...REVIEW_TAGS] : [],
      onQueryStarted: refreshMyShares,
    }),
  }),
});

export const {
  useTeamReviewsQuery,
  useLazyTeamReviewsQuery,
  useTeamReviewHistoryQuery,
  useTeamReviewPreviewQuery,
  useDecideTeamReviewMutation,
  usePendingApprovalsQuery,
  useLazyPendingApprovalsQuery,
  useApprovalHistoryQuery,
  usePendingApprovalPreviewQuery,
  useDecideApprovalMutation,
} = dataspaceApprovalsApi;
