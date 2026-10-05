export type PublicationStatus =
  // First stage of the two-stage flow: submitted, awaiting the submitter's
  // own team reviewer (team_admin). Per the dataspace approval-authority
  // Tenant approval authority:
  // team review has three outcomes — approve (forwards to PENDING_APPROVAL,
  // the organization reviewer's stage, decided in ApprovalsView — the same
  // record, not a separate one), request changes (CHANGES_REQUESTED, sends
  // it back to the drafter), or reject.
  | 'PENDING_TEAM_REVIEW'
  | 'CHANGES_REQUESTED'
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

// The action vocabulary offered when editing a policy by hand — a subset of
// ODRL's own action vocabulary (https://www.w3.org/TR/odrl-vocab/#term-action),
// narrowed to the ones that make sense for a data product access policy.
// Matches the vocabulary introduced in PR #1291's publish wizard, so the
// same rule shape/edit actions read the same wherever a policy is edited.
export type OdrlAction =
  | 'use'
  | 'read'
  | 'distribute'
  | 'modify'
  | 'reproduce'
  | 'aggregate'
  | 'anonymize'
  | 'extract'
  | 'transfer';

// One rule in a hand-edited (non-template) policy. `constraint` is a single
// free-text qualifier (e.g. "within EU only") rather than a structured ODRL
// leftOperand/operator/rightOperand triple — simpler to author, and neither
// this screen nor the publish wizard submits to a real endpoint yet.
export interface CustomPolicyRule {
  id: string;
  type: PolicyClauseType;
  action: OdrlAction;
  constraint?: string;
}

export interface Dataspace {
  id: string;
  name: string;
  description: string;
  memberCount: number;
}

export interface PublicationSamplePreview {
  rowCount: number;
  sizeLabel: string;
  columns: { key: string; type: string }[];
  rows: Record<string, string>[];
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
  // Set when a team reviewer sends a publication back to the drafter
  // (CHANGES_REQUESTED) — shown to the drafter the same way rejectedReason
  // is. Resubmitting isn't wired up yet; this only records why.
  changesRequestedReason?: string;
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
  // Team-stage-only fields, populated while PENDING_TEAM_REVIEW. The team
  // reviewer sees this sample to judge the request; the organization
  // reviewer who decides the second stage sees metadata only, never this.
  samplePreview?: PublicationSamplePreview;
  // Per the approval-authority ADR, only the organization reviewer may add
  // rules (narrowing use only) — the team reviewer never edits or deletes
  // the drafter's own rules, only reviews them and comments.
  customPolicyRules?: CustomPolicyRule[];
  // Left by the team reviewer for the organization reviewer to read —
  // visible to the organization reviewer only, never shown to the drafter.
  // (Renamed from internalNoteForOrgAdmin: "org admin" was never accurate —
  // the second stage is the organization reviewer role, not organization_admin,
  // which carries no dataspace authority on its own.)
  reviewerComment?: string;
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
