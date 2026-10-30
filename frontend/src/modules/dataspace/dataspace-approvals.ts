import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import type {
  ApiPendingPublication,
  ApiTeamReviewPublication,
  DecideApprovalRequest,
  DecideTeamReviewRequest,
  PendingApprovalItem,
  TeamReviewItem,
} from './interface';
import { toPendingApprovalItem, toTeamReviewItem } from './mappers';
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
    decideTeamReview: builder.mutation<void, DecideTeamReviewRequest>({
      query: ({ id, decision, reason, comment }) => ({
        url: `/dataspace-approvals/team-reviews/${id}/decide/`,
        method: 'POST',
        body: { decision, reason: reason ?? '', comment: comment ?? '' },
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
  useDecideTeamReviewMutation,
  usePendingApprovalsQuery,
  useDecideApprovalMutation,
} = dataspaceApprovalsApi;
