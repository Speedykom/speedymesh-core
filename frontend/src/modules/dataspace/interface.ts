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

// ─── Review API (/api/dataspace-approvals/) ──────────────────────────────────
// The shapes the review endpoints answer with, as the backend serializes them
// (backend/dataspace_approval/serializers.py). Kept apart from the screen
// types below: mappers.ts is the one place that turns one into the other.

export type ApiPublicationStatus =
  | 'draft'
  | 'pending_team_review'
  | 'changes_requested'
  | 'pending_approval'
  | 'approved'
  | 'dataspace_refused'
  | 'rejected'
  | 'revoked'
  // The drafter took it back while it was in team review or sent back for
  // changes; it leaves the reviewers' queues.
  | 'withdrawn';

// The API's word for a duty is ODRL's: obligation.
export type ApiRuleType = 'permission' | 'prohibition' | 'obligation';

export interface ApiPolicyConstraint {
  leftOperand: ConstraintLeftOperand;
  operator: ConstraintOperator;
  // JSON on the wire: the builder sends strings, but nothing stops a number.
  rightOperand: unknown;
}

// A rule as stored on the publication. `authored_by` is a user ID, set by the
// server from whoever saved the rule, never by the client.
export interface ApiPublicationRule {
  id?: string;
  type: ApiRuleType | string;
  action: OdrlAction;
  constraint?: ApiPolicyConstraint[];
  authored_by?: string;
}

interface ApiDataProductSummary {
  id: string;
  name: string;
}

interface ApiSovereignTenantSummary {
  id: string;
  org_name: string;
}

// GET team-reviews/: a publication waiting for the caller's team review. The
// caller's own drafts are listed too, told apart by drafted_by_keycloak_user_id.
export interface ApiTeamReviewPublication {
  id: number;
  data_product: ApiDataProductSummary;
  dataspace_id: string;
  asset_id: string;
  visibility: 'listed' | 'unlisted';
  status: ApiPublicationStatus;
  description: string;
  revision: number;
  rules: ApiPublicationRule[];
  policy_template_ref: string;
  drafted_by_keycloak_user_id: string;
  drafted_by_display_name: string | null;
  published_at: string;
  sovereign_tenant: ApiSovereignTenantSummary;
}

// The team stage as the organization reviewer sees it. The comment was left
// for them alone; the drafter never sees it.
export interface ApiTeamDecision {
  decided_by_keycloak_user_id: string;
  decided_by_display_name: string | null;
  decided_at: string;
  comment: string;
}

// GET pending-approvals/: a publication waiting for the organization
// reviewer. team_decision is null when no team review took place on this
// revision: the tenant has team review off, or the drafter is the team's own
// admin. Either way the organization review is the only one.
export interface ApiPendingPublication {
  id: number;
  data_product: ApiDataProductSummary;
  dataspace_id: string;
  asset_id: string;
  visibility: 'listed' | 'unlisted';
  status: ApiPublicationStatus;
  published_at: string;
  sovereign_tenant: ApiSovereignTenantSummary;
  policy_template_ref: string;
  // The revision under review: a decision is sent back with it and only
  // applies to that version (SPEED-1285).
  revision: number;
  // Blank for a publication made before drafting recorded the drafter.
  drafted_by_keycloak_user_id: string;
  drafted_by_display_name: string | null;
  team_decision: ApiTeamDecision | null;
}

// Whether the product's output could be read: `no_data` when it has none yet,
// `unavailable` when storage didn't answer or the file couldn't be parsed.
export type ApiDataStatus = 'available' | 'no_data' | 'unavailable';

export interface ApiPreviewColumn {
  name: string;
  type: string;
}

// GET pending-approvals/{id}/preview/: the structure and size only. The
// organization stage never gets a row value (SPEED-1666). Whatever isn't
// known is null, never an empty list.
export interface ApiOrganizationReviewPreview {
  data_product_id: string;
  domain: string | null;
  output_port_location: string | null;
  data_status: ApiDataStatus;
  row_count: number | null;
  size_bytes: number | null;
  columns: ApiPreviewColumn[] | null;
  // Read from the product's output, else its data contract.
  columns_source: 'data' | 'data_contract' | null;
}

// GET team-reviews/{id}/preview/: the same, plus a sample of up to
// sample_limit rows. sample_rows is null when the output couldn't be read.
export interface ApiTeamReviewPreview extends ApiOrganizationReviewPreview {
  sample_rows: Record<string, unknown>[] | null;
  sample_limit: number;
  masked: boolean;
}

export type TeamReviewDecision = 'approved' | 'changes_requested' | 'rejected';

// The latest decision at one stage, as a history row carries it. Never the
// team reviewer's comment: the organization side gets that through
// ApiTeamDecision, and the team's own history doesn't show it.
export interface ApiStageDecision {
  decision: TeamReviewDecision;
  reason: string;
  publication_revision: number;
  decided_by_keycloak_user_id: string;
  decided_by_display_name: string | null;
  decided_at: string;
}

// GET team-reviews/history/: the team queue's row plus the team's latest
// decision on it, null while it waits for its first one.
export interface ApiTeamReviewHistoryRow extends ApiTeamReviewPublication {
  team_decision: ApiStageDecision | null;
}

// GET pending-approvals/history/: the organization queue's row plus its
// revision and the organization's latest decision. team_decision is the team
// decision on the revision that decision applies to.
export interface ApiApprovalHistoryRow extends ApiPendingPublication {
  revision: number;
  organization_decision: ApiStageDecision | null;
}

// Both history endpoints answer with one page and the rows per status for
// the same search, whatever the status filter.
export interface ApiReviewHistoryPage<Row> {
  count: number;
  // The page served: the backend serves the last page for one past the end.
  page: number;
  page_size: number;
  next: string | null;
  previous: string | null;
  status_counts: Partial<Record<ApiPublicationStatus, number>>;
  results: Row[];
}

export interface ReviewHistoryArgs {
  // Leaves out what is still waiting for this review (the History tab).
  decided?: boolean;
  // Omitted for every status.
  status?: ApiPublicationStatus;
  search?: string;
  page?: number;
  pageSize?: number;
}

// POST team-reviews/{id}/decide/. The team reviewer reviews, never writes
// policy (ADR §3): the backend refuses any field beyond these four.
export interface DecideTeamReviewRequest {
  id: number;
  decision: TeamReviewDecision;
  // Shown to the drafter; required for changes_requested and rejected.
  reason?: string;
  // For the organization reviewer only.
  comment?: string;
  // The revision the reviewer looked at. Required by the backend since
  // SPEED-1476: a newer current revision answers 409, so a decision never
  // lands on a version nobody on the team reviewed.
  revision: number;
}

export type ApprovalDecision = 'approved' | 'rejected';

// POST pending-approvals/{id}/decide/.
export interface DecideApprovalRequest {
  id: number;
  decision: ApprovalDecision;
  // Shown to the drafter; required for rejected.
  reason?: string;
  // The revision the reviewer looked at. Required by the backend since
  // SPEED-1285: a newer current revision answers 409, so a decision never
  // lands on a version nobody reviewed.
  revision: number;
}

// ─── Review screens ──────────────────────────────────────────────────────────

// A stored rule as a reviewer reads it: the shared rule shape from the
// builder, plus every constraint the rule carries. The builder writes at most
// one, but the API takes a list, and a reviewer has to see all of them.
// `type` is null for a rule type this screen doesn't know yet; `rawType`
// keeps what the API sent, so the rule is still shown rather than dropped.
export interface ReviewedPolicyRule extends Omit<CustomPolicyRule, 'type'> {
  type: PolicyClauseType | null;
  rawType: string;
  constraints: PolicyConstraint[];
}

// The latest decision at one stage, as the review screens show it.
export interface StageDecisionSummary {
  decision: TeamReviewDecision;
  reason: string;
  revision: number;
  // User ID, never a display name (ADR §4).
  decidedById: string;
  decidedByName: string | null;
  decidedAt: string;
}

// A row in Team approvals.
export interface TeamReviewItem {
  id: number;
  status: ApiPublicationStatus;
  dataProductId: string;
  dataProductName: string;
  dataspaceId: string;
  assetId: string;
  description: string;
  revision: number;
  rules: ReviewedPolicyRule[];
  policyTemplateRef: string;
  // User ID, never a display name (ADR §4).
  submittedById: string;
  submittedByName: string | null;
  submittedAt: string;
  // The team's latest decision, on whichever revision that was. Null while
  // the publication waits for its first one.
  latestDecision: StageDecisionSummary | null;
}

export interface TeamDecisionSummary {
  decidedById: string;
  decidedByName: string | null;
  decidedAt: string;
  comment: string;
}

// A row in Approvals.
export interface PendingApprovalItem {
  id: number;
  status: ApiPublicationStatus;
  dataProductId: string;
  dataProductName: string;
  dataspaceId: string;
  assetId: string;
  policyTemplateRef: string;
  revision: number;
  // User ID, never a display name (ADR §4). Blank for a publication made
  // before drafting recorded the drafter.
  submittedById: string;
  submittedByName: string | null;
  submittedAt: string;
  // The team reviewer who approved it, so the self-check refuses them at
  // this stage too. Undefined when team review didn't take part.
  forwardedById?: string;
  teamDecision: TeamDecisionSummary | null;
  // The organization's latest decision. Null while it waits for its first
  // one, and on a row from the queue, which only lists those.
  organizationDecision: StageDecisionSummary | null;
}

// One page of a review history, with the rows per status for the search.
export interface ReviewHistoryPage<Item> {
  items: Item[];
  count: number;
  page: number;
  pageSize: number;
  statusCounts: Partial<Record<ApiPublicationStatus, number>>;
}

// What either reviewer sees of a publication's data. `columns` is null when
// neither the product's output nor its data contract declares any.
export interface ReviewDataStructure {
  domain: string | null;
  outputPortLocation: string | null;
  dataStatus: ApiDataStatus;
  rowCount: number | null;
  sizeBytes: number | null;
  columns: ApiPreviewColumn[] | null;
  columnsFromContract: boolean;
}

// The team reviewer's view: the structure plus a sample, its values already
// turned into text. sampleRows is null when the output couldn't be read.
export interface TeamReviewDataPreview extends ReviewDataStructure {
  // A missing value stays null, apart from an empty one.
  sampleRows: Record<string, string | null>[] | null;
  sampleLimit: number;
  masked: boolean;
}
