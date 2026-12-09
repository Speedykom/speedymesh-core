import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';
import {
  readExportResult,
  type AuditExportResult,
} from '@/common/redux/auditLogApi';
import { dataspaceApprovalsApi } from './dataspace-approvals';
import { viewerTimeZone } from '@/common/utils/datetime';
import {
  activityQueryString,
  type ActivityArgs,
  type ActivityFilters,
  type ApiActivityStats,
  type ApiActivityPage,
} from './activity';

// The dataspace publishing API (/api/dataspace-approvals/), as the backend sends
// it. The screens never use these shapes directly: publication-mappers.ts turns
// them into the types in interface.ts, so what the backend calls things lives
// in one place.

export type ApiPublicationStatus =
  | 'draft'
  | 'pending_team_review'
  | 'changes_requested'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'revoked'
  | 'withdrawn'
  | 'dataspace_refused';

export type ApiRuleType = 'permission' | 'prohibition' | 'obligation' | 'duty';

export interface ApiConstraint {
  leftOperand: string;
  operator: string;
  rightOperand: unknown;
}

export interface ApiRule {
  id?: string;
  type: ApiRuleType;
  action: string;
  constraint?: ApiConstraint[];
  // Stored rules also say who wrote them. The server sets this itself and
  // refuses it on input.
  authored_by?: string;
}

// Why a publication came back or was refused, as its drafter sees it. Only
// there while the publication is back with the drafter, otherwise null.
export interface ApiLatestDecision {
  stage: string;
  decision: string;
  reason: string;
  publication_revision: number;
  decided_at: string;
}

export interface ApiPublication {
  id: number;
  data_product: { id: string; name: string };
  dataspace_id: string;
  asset_id: string;
  visibility: 'listed' | 'unlisted';
  status: ApiPublicationStatus;
  description: string;
  revision: number;
  rules: ApiRule[];
  policy_template_ref: string;
  // When the draft was made.
  published_at: string;
  // When the organization approval made the publication live, why the
  // dataspace refused it, and the latest decision that sent it back to its
  // drafter.
  approved_at?: string | null;
  dataspace_refusal_reason?: string;
  latest_decision?: ApiLatestDecision | null;
  // Transfers wait for a dataspace manager's decision on each request.
  manual_review_required?: boolean;
  revoked_at?: string | null;
  revocation_reason?: string;
  // The drafter's user ID, which edit, submit, withdraw and delete compare
  // against (they answer 404 to anyone else). The name is for showing only.
  drafted_by_keycloak_user_id?: string;
  drafted_by_display_name?: string | null;
  sovereign_tenant: { id: string; org_name: string };
}

export interface ApiPublicationInput {
  data_product?: string;
  dataspace_id?: string;
  visibility?: 'listed' | 'unlisted';
  description?: string;
  policy_template_ref?: string;
  manual_review_required?: boolean;
  rules?: ApiRule[];
}

export interface ApiPublishableProduct {
  id: string;
  name: string;
  organization: string;
  access_type: string;
  domain: string | null;
  // What each of the organization's dataspaces already has for this product,
  // so the wizard can say a product is already published there.
  publications: {
    id: number;
    asset_id: string;
    dataspace_id: string;
    status: ApiPublicationStatus;
    revision: number;
  }[];
}

export interface ApiDataspace {
  id: string;
  label: string;
}

// A request the tenant sends for an outside participant's data
// (/api/dataspace-approvals/outgoing-requests/, SPEED-1294). A draft is its
// author's alone; once sent, the whole tenant sees it.
export type ApiOutgoingRequestStatus =
  | 'draft'
  | 'sent'
  | 'claimed'
  | 'negotiating'
  | 'agreement_pending'
  | 'accepted'
  | 'transferring'
  | 'received'
  | 'declined'
  | 'refused'
  | 'expired'
  | 'failed'
  | 'cancelled';

// What arrived at the connector's sink. The data itself stays there (ADR §8):
// SpeedyMesh only keeps this receipt.
export interface ApiOutgoingRequestReceipt {
  sha256: string;
  bytes: number | null;
  format: string;
  sink_ref: string;
  received_at: string | null;
}

export interface ApiOutgoingRequest {
  id: string;
  status: ApiOutgoingRequestStatus;
  team_id: string;
  team_name: string | null;
  drafted_by_keycloak_id: string;
  drafted_by_display_name: string | null;
  sent_by_keycloak_id: string;
  sent_by_display_name: string | null;
  publisher_did: string;
  asset_id: string;
  purpose: string;
  note: string;
  negotiation_id: string;
  agreement_id: string;
  decision_record: unknown;
  policy_snapshot: unknown;
  agreement_reported_at: string | null;
  accepted_by_keycloak_id: string;
  accepted_by_display_name: string | null;
  accepted_at: string | null;
  refusal_reason: string;
  transfer_id: string;
  receipt: ApiOutgoingRequestReceipt | null;
  error: { code: string; reason: string } | null;
  created_at: string;
  sent_at: string | null;
  updated_at: string;
}

export interface ApiOutgoingRequestInput {
  team_id: string;
  publisher_did: string;
  asset_id: string;
  purpose: string;
  note?: string;
}

// A request an outside participant sent for one of the tenant's publications.
export type ApiEngineOutcome = 'pending' | 'agreed' | 'declined';

export type ApiReviewStatus =
  | 'not_required'
  | 'pending'
  | 'approved'
  | 'declined';

export type ApiClauseResult = 'PASSED' | 'FAILED' | 'NOT_EVALUATED';

export interface ApiDecisionClause {
  rule_id?: string;
  rule_type: 'permission' | 'prohibition' | 'obligation';
  action: string;
  constraint?: ApiConstraint[];
  result: ApiClauseResult;
  credential_id?: string;
}

// The policy engine's decision as the connector reported it.
export interface ApiDecisionRecord {
  policy_id: string;
  evaluated_at: string;
  outcome: 'PERMIT' | 'DENY';
  credentials: { id: string; type: string; issuer: string }[];
  clauses: ApiDecisionClause[];
}

export interface ApiReceivedRequest {
  id: number;
  publication: { id: number; product_name: string; dataspace_id: string };
  requester_did: string;
  requester_org: string;
  purpose: string;
  consumer_credentials: string[];
  requested_at: string;
  engine_outcome: ApiEngineOutcome;
  engine_reason: string;
  engine_decided_at: string | null;
  agreement_id: string;
  decision_record: ApiDecisionRecord | null;
  review_required: boolean;
  review_status: ApiReviewStatus;
  reviewed_by_keycloak_id: string;
  reviewed_at: string | null;
  review_reason: string;
  transfers: { id: string; state: ApiTransferState }[];
}

export interface ApiReceivedRequestsPage {
  count: number;
  next: string | null;
  previous: string | null;
  results: ApiReceivedRequest[];
}

export interface ReceivedRequestsArgs {
  reviewStatus?: ApiReviewStatus;
  publication?: number;
  page?: number;
  pageSize?: number;
}

export interface DecideReceivedRequestArgs {
  id: number;
  decision: 'approved' | 'declined';
  reason: string;
}

// A transfer made from one of the tenant's publications.
export type ApiTransferState =
  | 'REQUESTED'
  | 'PROVISIONING'
  | 'STARTED'
  | 'COMPLETED'
  | 'FAILED'
  | 'TERMINATED';

export interface ApiTransfer {
  id: string;
  publication: { id: number; product_name: string };
  state: ApiTransferState;
  consumer_did: string;
  consumer_name: string | null;
  agreement_id: string;
  data_plane: string;
  target_host: string | null;
  bytes_transferred: number | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  // Empty unless the transfer failed or was terminated.
  error_code: string;
}

export interface ApiTransfersPage {
  count: number;
  page: number;
  page_size: number;
  next: string | null;
  previous: string | null;
  results: ApiTransfer[];
}

export interface TransfersArgs {
  state?: ApiTransferState;
  publication?: number;
  // ISO 8601: only the transfers created then or later.
  since?: string;
  page?: number;
  pageSize?: number;
}

// Only the filters that are set go on the query string.
function pageParams(args: {
  page?: number;
  pageSize?: number;
  [key: string]: string | number | undefined;
}) {
  const { page, pageSize, ...filters } = args;
  const params: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params[key] = value;
  }
  if (pageSize) params.page_size = pageSize;
  if (page && page > 1) params.page = page;
  return params;
}

// A submit puts a publication in the team's queue, a withdraw takes it out,
// and a revoke changes how the organization's history shows it. Never
// optimistic: only once the backend agreed.
async function refreshReviewQueues(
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
  } catch {
    return;
  }
  dispatch(
    dataspaceApprovalsApi.util.invalidateTags([
      'TeamReviews',
      'PendingApprovals',
    ])
  );
}

export const dataspaceApi = createApi({
  reducerPath: 'dataspaceApi',
  baseQuery,
  tagTypes: [
    'Publication',
    'PublishableProduct',
    'Dataspace',
    'OutgoingRequest',
    'ReceivedRequest',
    'Transfer',
  ],
  endpoints: (builder) => ({
    listPublications: builder.query<ApiPublication[], void>({
      query: () => 'dataspace-approvals/publications/',
      providesTags: ['Publication'],
    }),
    getPublication: builder.query<ApiPublication, number>({
      query: (id) => `dataspace-approvals/publications/${id}/`,
      providesTags: (_result, _error, id) => [{ type: 'Publication', id }],
    }),
    createPublication: builder.mutation<ApiPublication, ApiPublicationInput>({
      query: (body) => ({
        url: 'dataspace-approvals/publications/',
        method: 'POST',
        body,
      }),
      // A new draft changes the products' "already published" summary too.
      invalidatesTags: ['Publication', 'PublishableProduct'],
    }),
    updatePublication: builder.mutation<
      ApiPublication,
      { id: number; changes: ApiPublicationInput }
    >({
      query: ({ id, changes }) => ({
        url: `dataspace-approvals/publications/${id}/`,
        method: 'PATCH',
        body: changes,
      }),
      // A draft can move to another dataspace, and the products' "already
      // published" summary is kept per dataspace, so it changes too.
      invalidatesTags: ['Publication', 'PublishableProduct'],
    }),
    deletePublication: builder.mutation<void, number>({
      query: (id) => ({
        url: `dataspace-approvals/publications/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Publication', 'PublishableProduct'],
    }),
    submitPublication: builder.mutation<ApiPublication, number>({
      query: (id) => ({
        url: `dataspace-approvals/publications/${id}/submit/`,
        method: 'POST',
      }),
      invalidatesTags: ['Publication', 'PublishableProduct'],
      onQueryStarted: refreshReviewQueues,
    }),
    // The drafter takes it back while it is in team review or sent back for
    // changes. It leaves the reviewers' queues and frees the product.
    withdrawPublication: builder.mutation<ApiPublication, number>({
      query: (id) => ({
        url: `dataspace-approvals/publications/${id}/withdraw/`,
        method: 'POST',
      }),
      invalidatesTags: ['Publication', 'PublishableProduct'],
      onQueryStarted: refreshReviewQueues,
    }),
    // The manager's. Each answers the publication as it now stands.
    revokePublication: builder.mutation<
      { publication: ApiPublication },
      { id: number; reason: string }
    >({
      query: ({ id, reason }) => ({
        url: `dataspace-approvals/live-publications/${id}/revoke/`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['Publication', 'PublishableProduct'],
      onQueryStarted: refreshReviewQueues,
    }),
    setManualReview: builder.mutation<
      { publication: ApiPublication },
      { id: number; enabled: boolean }
    >({
      query: ({ id, enabled }) => ({
        url: `dataspace-approvals/live-publications/${id}/manual-review/`,
        method: 'POST',
        body: { enabled },
      }),
      invalidatesTags: ['Publication'],
    }),
    listPublishableProducts: builder.query<ApiPublishableProduct[], void>({
      query: () => 'dataspace-approvals/publishable-products/',
      providesTags: ['PublishableProduct'],
    }),
    listDataspaces: builder.query<ApiDataspace[], void>({
      query: () => 'dataspace-approvals/dataspaces/',
      providesTags: ['Dataspace'],
    }),
    listOutgoingRequests: builder.query<ApiOutgoingRequest[], void>({
      query: () => 'dataspace-approvals/outgoing-requests/',
      providesTags: ['OutgoingRequest'],
    }),
    getOutgoingRequest: builder.query<ApiOutgoingRequest, string>({
      query: (id) => `dataspace-approvals/outgoing-requests/${id}/`,
      providesTags: (_result, _error, id) => [{ type: 'OutgoingRequest', id }],
    }),
    createOutgoingRequest: builder.mutation<
      ApiOutgoingRequest,
      ApiOutgoingRequestInput
    >({
      query: (body) => ({
        url: 'dataspace-approvals/outgoing-requests/',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['OutgoingRequest'],
    }),
    updateOutgoingRequest: builder.mutation<
      ApiOutgoingRequest,
      { id: string; changes: Partial<ApiOutgoingRequestInput> }
    >({
      query: ({ id, changes }) => ({
        url: `dataspace-approvals/outgoing-requests/${id}/`,
        method: 'PATCH',
        body: changes,
      }),
      invalidatesTags: ['OutgoingRequest'],
    }),
    deleteOutgoingRequest: builder.mutation<void, string>({
      query: (id) => ({
        url: `dataspace-approvals/outgoing-requests/${id}/`,
        method: 'DELETE',
      }),
      invalidatesTags: ['OutgoingRequest'],
    }),
    // The manager's steps. Each answers the request as it now stands, or a
    // 409 when it had already moved on.
    sendOutgoingRequest: builder.mutation<ApiOutgoingRequest, string>({
      query: (id) => ({
        url: `dataspace-approvals/outgoing-requests/${id}/send/`,
        method: 'POST',
        body: {},
      }),
      invalidatesTags: ['OutgoingRequest'],
    }),
    acceptOutgoingRequest: builder.mutation<ApiOutgoingRequest, string>({
      query: (id) => ({
        url: `dataspace-approvals/outgoing-requests/${id}/accept/`,
        method: 'POST',
        body: {},
      }),
      invalidatesTags: ['OutgoingRequest'],
    }),
    refuseOutgoingRequest: builder.mutation<
      ApiOutgoingRequest,
      { id: string; reason: string }
    >({
      query: ({ id, reason }) => ({
        url: `dataspace-approvals/outgoing-requests/${id}/refuse/`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['OutgoingRequest'],
    }),
    cancelOutgoingRequest: builder.mutation<ApiOutgoingRequest, string>({
      query: (id) => ({
        url: `dataspace-approvals/outgoing-requests/${id}/cancel/`,
        method: 'POST',
        body: {},
      }),
      invalidatesTags: ['OutgoingRequest'],
    }),
    listReceivedRequests: builder.query<
      ApiReceivedRequestsPage,
      ReceivedRequestsArgs
    >({
      query: ({ reviewStatus, publication, page, pageSize }) => ({
        url: 'dataspace-approvals/received-requests/',
        params: pageParams({
          review_status: reviewStatus,
          publication,
          page,
          pageSize,
        }),
      }),
      providesTags: ['ReceivedRequest'],
    }),
    getReceivedRequest: builder.query<ApiReceivedRequest, number>({
      query: (id) => `dataspace-approvals/received-requests/${id}/`,
      providesTags: (_result, _error, id) => [{ type: 'ReceivedRequest', id }],
    }),
    // Answers the request as it now stands, or a 409.
    decideReceivedRequest: builder.mutation<
      ApiReceivedRequest,
      DecideReceivedRequestArgs
    >({
      query: ({ id, decision, reason }) => ({
        url: `dataspace-approvals/received-requests/${id}/decide/`,
        method: 'POST',
        body: { decision, reason },
      }),
      invalidatesTags: ['ReceivedRequest', 'Transfer'],
    }),
    listTransfers: builder.query<ApiTransfersPage, TransfersArgs>({
      query: ({ state, publication, since, page, pageSize }) => ({
        url: 'dataspace-approvals/dataspace-transfers/',
        params: pageParams({ state, publication, since, page, pageSize }),
      }),
      providesTags: ['Transfer'],
    }),
    // One page of the activity; each page and filter is its own cache entry.
    listActivity: builder.query<ApiActivityPage, ActivityArgs>({
      query: (args) => {
        const query = activityQueryString(args);
        return `dataspace-approvals/dataspace-activity/${query ? `?${query}` : ''}`;
      },
    }),
    // The figures over the same rows, "today" in the viewer's time zone.
    getActivityStats: builder.query<ApiActivityStats, ActivityFilters>({
      query: (filters) => {
        const query = new URLSearchParams(activityQueryString(filters));
        const timeZone = viewerTimeZone();
        if (timeZone) query.set('tz', timeZone);
        return `dataspace-approvals/dataspace-activity/stats/?${query}`;
      },
    }),
    // The CSV of the same rows. Used as a lazy query; the file is not kept.
    exportActivity: builder.query<AuditExportResult, ActivityFilters>({
      query: (filters) => {
        const query = activityQueryString(filters);
        return {
          url: `dataspace-approvals/dataspace-activity/export/${query ? `?${query}` : ''}`,
          responseHandler: (response: Response) => response.blob(),
        };
      },
      // A file cut at the backend's limit says so in the same headers as the audit trail's.
      transformResponse: readExportResult,
      keepUnusedDataFor: 0,
    }),
  }),
});

export const {
  useListPublicationsQuery,
  useGetPublicationQuery,
  useCreatePublicationMutation,
  useUpdatePublicationMutation,
  useDeletePublicationMutation,
  useSubmitPublicationMutation,
  useWithdrawPublicationMutation,
  useRevokePublicationMutation,
  useSetManualReviewMutation,
  useListPublishableProductsQuery,
  useListDataspacesQuery,
  useListOutgoingRequestsQuery,
  useGetOutgoingRequestQuery,
  useCreateOutgoingRequestMutation,
  useUpdateOutgoingRequestMutation,
  useDeleteOutgoingRequestMutation,
  useSendOutgoingRequestMutation,
  useAcceptOutgoingRequestMutation,
  useRefuseOutgoingRequestMutation,
  useCancelOutgoingRequestMutation,
  useListReceivedRequestsQuery,
  useGetReceivedRequestQuery,
  useDecideReceivedRequestMutation,
  useListTransfersQuery,
  useListActivityQuery,
  useGetActivityStatsQuery,
  useLazyExportActivityQuery,
} = dataspaceApi;
