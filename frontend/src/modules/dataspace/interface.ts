import type { ApiRule } from './dataspace-api';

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
// Internally named to match ODRL's own vocabulary term for the concept (a duty
// nested under a permission); the wire format's top-level policy key is
// `obligation` (the ODRL policy contract):
// mapped at whichever boundary eventually builds the real ODRL payload.
export type PolicyClauseType = 'permission' | 'prohibition' | 'duty';

// The action vocabulary offered in the custom policy builder — a subset of
// ODRL's own action vocabulary (https://www.w3.org/TR/odrl-vocab/#term-action),
// narrowed to the ones that make sense for a data product access policy.
// delete/inform/attribute exist specifically so a duty can say what it
// actually obligates. The policy contract uses these
// two for its duties, and a permission/prohibition rarely needs them. #1340's
// backend is aligning to the same vocabulary, so this stays the one list.
export type OdrlAction =
  | 'use'
  | 'read'
  | 'distribute'
  | 'modify'
  | 'reproduce'
  | 'aggregate'
  | 'anonymize'
  | 'extract'
  | 'transfer'
  | 'delete'
  | 'inform'
  | 'attribute';

// The left operand vocabulary offered in the builder — a subset of ODRL's
// own left-operand vocabulary, matching the constraints already in use in
// the Adapter API policy contract.
export type ConstraintLeftOperand =
  | 'purpose'
  | 'spatial'
  | 'dateTime'
  | 'elapsedTime'
  | 'count';

export type ConstraintOperator = 'eq' | 'neq' | 'lt' | 'lteq' | 'gt' | 'gteq';

// Matches the {leftOperand, operator, rightOperand} triple the adapter API
// expects on the wire (the ODRL policy contract),
// structured from the start instead of free text, so nothing has to be
// reverse-engineered once a rule reaches a real policy.
export interface PolicyConstraint {
  leftOperand: ConstraintLeftOperand;
  operator: ConstraintOperator;
  rightOperand: string;
}

// One rule in a policy — whether hand-built in the custom wizard or stored as
// part of a template, the shape is the same, so editing a template never has
// to reverse-engineer prose back into structure (see PublishModal's
// editSelectedAsCustom). `authoredBy` is a user ID, never a display name
// Tenant-scoped authority:
// compared against the current viewer to gate the builder's restrict-only mode.
export interface CustomPolicyRule {
  id: string;
  type: PolicyClauseType;
  action: OdrlAction;
  constraint?: PolicyConstraint;
  authoredBy: string;
  // What the server stored for this rule, kept as it was read. The screens hold
  // one constraint as text, so saving a rule they did not change must send back
  // all of its constraints and the original type of each value. Never shown;
  // only publication-mappers.ts reads and sets it.
  stored?: ApiRule;
}

// A template's own rules use the same CustomPolicyRule shape as the wizard's
// hand-built policy — see the interface comment above.
//
// status/proposedBy implement the ADR §5 review flow: saving a template
// always creates a new one with status 'proposed', never mutates or replaces
// an existing entry (that would change a policy URN in place, forbidden by
// the policy contract). A template with no status is a committed,
// organization-visible one (the built-ins). A 'proposed' template is visible
// only to its proposer until a dataspace_manager commits it.
export type PolicyTemplateStatus = 'committed' | 'proposed';

export interface PolicyTemplate {
  id: string;
  name: string;
  summary: string;
  clauses: CustomPolicyRule[];
  status?: PolicyTemplateStatus;
  proposedBy?: string;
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
  // Display name, for showing only. Self-checks compare submittedById, the
  // drafter's user ID (ADR §4): two people can share a display name.
  submittedBy: string;
  // The drafter's user ID, never a display name — needed to tell their own
  // rules apart from ones the organization reviewer added (authoredBy is
  // also an ID; comparing it against submittedBy, a name, never matches).
  submittedById: string;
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
  // The team admin who forwarded this to the organization reviewer —
  // distinct from submittedBy, since the team admin deciding the first stage
  // is usually not the same person who submitted it. Used to attribute
  // reviewerComment ("Note from {forwardedBy}"). A display name: the
  // organization-stage self-check compares forwardedById.
  forwardedBy?: string;
  forwardedById?: string;
  // Left by the team reviewer for the organization reviewer to read —
  // visible to the organization reviewer only, never shown to the drafter.
  // (Renamed from internalNoteForOrgAdmin: "org admin" was never accurate —
  // the second stage is the organization reviewer role, not organization_admin,
  // which carries no dataspace authority on its own.)
  reviewerComment?: string;
  // The drafter's own policy rules, set when the publication was submitted,
  // plus whatever the organization reviewer has added — a single array, not
  // two, since PolicyRuleBuilder's restrict-only mode tells them apart by
  // authoredBy (ADR §5: the organization reviewer may only ADD rules that
  // narrow use; neither reviewer edits or deletes the drafter's own).
  // Editing this never changes the shared PolicyTemplate itself.
  customPolicyRules?: CustomPolicyRule[];
  // What the organization reviewer gets to see of the underlying data:
  // column names and types only — deliberately no row-level sample here
  // (unlike a team admin's own view of the same asset via samplePreview),
  // so the shape can't leak actual data.
  schemaPreview?: PublicationSchemaPreview;
  // Team-stage-only field, populated while PENDING_TEAM_REVIEW. The team
  // reviewer sees this sample to judge the request; the organization
  // reviewer who decides the second stage sees schemaPreview only, never this.
  samplePreview?: PublicationSamplePreview;
}

export interface PublicationSchemaPreview {
  rowCount: number;
  sizeLabel: string;
  columns: { key: string; type: string }[];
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
