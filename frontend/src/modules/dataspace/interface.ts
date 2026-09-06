export type PublicationStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'DATASPACE_REFUSED'
  | 'REVOKED';

export type Visibility = 'LISTED' | 'UNLISTED';

// Declined: a decision was made — by policy or by a person. Carries a reason. Don't retry as-is.
// Error: something broke — unreachable connector, failed transfer, malformed request. Carries a fault. Retryable.
export type TransferStatus =
  | 'REQUESTED'
  | 'AWAITING_DELIVERY'
  | 'DECLINED'
  | 'ERROR';

export type AuditEventType =
  | 'CATALOGUE_VIEWED'
  | 'TRANSFER_REQUESTED'
  | 'POLICY_CHECK_PASSED'
  | 'POLICY_CHECK_FAILED'
  | 'PUBLICATION_APPROVED'
  | 'PUBLICATION_REJECTED'
  | 'PUBLICATION_DATASPACE_REFUSED'
  | 'PUBLICATION_REVOKED'
  | 'AGREEMENT_SIGNED';

// permission: consumer may do this. prohibition: consumer must not do this.
// duty: consumer must actively do this. Rendered with distinct icons — a restriction
// and an obligation carry different consequences and shouldn't look identical.
export type PolicyClauseType = 'permission' | 'prohibition' | 'duty';

export interface PolicyClause {
  type: PolicyClauseType;
  text: string;
}

export interface PolicyTemplate {
  id: string;
  name: string;
  summary: string;
  clauses: PolicyClause[];
}

export interface Dataspace {
  id: string;
  name: string;
  description: string;
  memberCount: number;
}

export interface Publication {
  id: string;
  assetId: string;
  dataProductId: string;
  dataProductName: string;
  dataProductDomain: string;
  outputPort: string;
  dataspaceId: string;
  dataspaceName: string;
  policyId: string;
  policyName: string;
  status: PublicationStatus;
  visibility: Visibility;
  submittedBy: string;
  submittedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectedReason?: string;
  // Set automatically by the dataspace's own validation step, after our approval —
  // nobody types this; it's produced the same way a policy-check refusal is.
  dataspaceRefusedReason?: string;
  revokedAt?: string;
  description: string;
  requestsCount: number;
  viewsCount: number;
  lastActivityAt: string;
  // Internal choice about how requests against this offer are handled — not part of
  // what the offer promises, so it never appears in the "what others will see" preview.
  requireManualReview?: boolean;
}

export interface Transfer {
  id: string;
  publicationId: string;
  assetId: string;
  assetName: string;
  requesterOrg: string;
  requesterDid: string;
  requesterPurpose?: string;
  status: TransferStatus;
  requestedAt: string;
  lastUpdatedAt: string;
  agreementId: string;
  errorMessage?: string;
  decidedBy?: string;
  decidedAt?: string;
  declineReason?: string;
  // True when DECLINED was produced automatically by a policy/trust check rather than
  // typed by a colleague — shown in full on our own screens either way, since it's our
  // own policy and there's nothing to hide from ourselves.
  declinedAutomatically?: boolean;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  type: AuditEventType;
  actorOrg: string;
  assetName?: string;
  publicationId?: string;
  detail: string;
}

export interface OverviewMetrics {
  sharedAssets: number;
  pendingApproval: number;
  revoked: number;
  activeRequests: number;
  availableInCatalogue: number;
  myOutboundRequests: number;
}

export type ProviderCredentialStatus = 'verified' | 'expired' | 'unverified';

export interface CatalogueAsset {
  id: string;
  name: string;
  description: string;
  providerOrg: string;
  providerDomain: string;
  providerCredentialStatus?: ProviderCredentialStatus;
  dataspaceId: string;
  dataspaceName: string;
  policyId: string;
  policyName: string;
  domain: string;
  format: string;
  updateFrequency: string;
  lastUpdatedAt: string;
  tags: string[];
  recordCount?: string;
  // Undefined = visible to every member of the dataspace. When set, only these member
  // orgs can see this asset in the catalogue — each provider controls their own offer,
  // so the catalogue is never simply "all assets" for everyone.
  visibleToOrgs?: string[];
}

export type MyRequestStatus =
  | 'PENDING_PROVIDER_REVIEW'
  | 'AGREEMENT_SIGNED'
  | 'AWAITING_DELIVERY'
  | 'DECLINED'
  | 'ERROR';

export interface MyRequest {
  id: string;
  catalogueAssetId: string;
  assetName: string;
  providerOrg: string;
  dataspaceName: string;
  policyName: string;
  status: MyRequestStatus;
  requestedAt: string;
  lastUpdatedAt: string;
  agreementId?: string;
  purpose: string;
  declineReason?: string;
  // True when the provider's decision was an automatic policy/trust check rather than a
  // person declining. We only ever receive the shortened, policy-authored message in this
  // case — never the provider's internal detail — so the banner copy is worded accordingly.
  declinedAutomatically?: boolean;
  errorMessage?: string;
}
