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

export const dataspaceApi = createApi({
  reducerPath: 'dataspaceApi',
  baseQuery,
  tagTypes: ['Publication', 'PublishableProduct', 'Dataspace'],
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
} = dataspaceApi;
