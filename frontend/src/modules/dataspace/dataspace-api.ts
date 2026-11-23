import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from '@/common/redux/api';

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
  // When the draft was made; it is the only timestamp the API gives today.
  published_at: string;
  // Not on every backend yet: when the organization approval made the
  // publication live, why the dataspace refused it, and the latest decision
  // that sent it back to its drafter.
  approved_at?: string | null;
  dataspace_refusal_reason?: string;
  latest_decision?: ApiLatestDecision | null;
  sovereign_tenant: { id: string; org_name: string };
}

export interface ApiPublicationInput {
  data_product?: string;
  dataspace_id?: string;
  visibility?: 'listed' | 'unlisted';
  description?: string;
  policy_template_ref?: string;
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

export const dataspaceApi = createApi({
  reducerPath: 'dataspaceApi',
  baseQuery,
  tagTypes: [
    'Publication',
    'PublishableProduct',
    'Dataspace',
    'OutgoingRequest',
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
  }),
});

export const {
  useListPublicationsQuery,
  useGetPublicationQuery,
  useCreatePublicationMutation,
  useUpdatePublicationMutation,
  useDeletePublicationMutation,
  useSubmitPublicationMutation,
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
} = dataspaceApi;
