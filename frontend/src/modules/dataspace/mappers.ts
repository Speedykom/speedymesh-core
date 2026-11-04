// The one place the review API's rows become the review screens' types. Kept
// free of React and Redux so the mapping can be tested on its own.
import type {
  ApiApprovalHistoryRow,
  ApiOrganizationReviewPreview,
  ApiPendingPublication,
  ApiPolicyConstraint,
  ApiPublicationRule,
  ApiReviewHistoryPage,
  ApiRuleType,
  ApiStageDecision,
  ApiTeamReviewHistoryRow,
  ApiTeamReviewPreview,
  ApiTeamReviewPublication,
  PendingApprovalItem,
  PolicyClauseType,
  PolicyConstraint,
  ReviewDataStructure,
  ReviewHistoryPage,
  ReviewedPolicyRule,
  StageDecisionSummary,
  TeamReviewDataPreview,
  TeamReviewItem,
} from './interface';

// The builder calls an obligation a duty; ODRL and the API call it an
// obligation (policy_rules.py normalises "duty" to "obligation" on save).
const RULE_TYPE: Record<ApiRuleType, PolicyClauseType> = {
  permission: 'permission',
  prohibition: 'prohibition',
  obligation: 'duty',
};

// A constraint value as a reviewer reads it. The API stores it as JSON, so it
// can be a list or an object (several regions, a date range); String() would
// turn those into "[object Object]", so they are shown as compact JSON.
export function formatOperand(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function toConstraint(constraint: ApiPolicyConstraint): PolicyConstraint {
  return {
    leftOperand: constraint.leftOperand,
    operator: constraint.operator,
    rightOperand: formatOperand(constraint.rightOperand),
  };
}

function isKnownRuleType(type: string): type is ApiRuleType {
  return Object.prototype.hasOwnProperty.call(RULE_TYPE, type);
}

export function toReviewedRule(
  rule: ApiPublicationRule,
  index: number
): ReviewedPolicyRule {
  const constraints = (rule.constraint ?? []).map(toConstraint);
  return {
    // A rule saved before ids existed still needs a stable React key.
    id: rule.id || `rule-${index}`,
    type: isKnownRuleType(rule.type) ? RULE_TYPE[rule.type] : null,
    rawType: String(rule.type ?? ''),
    action: rule.action,
    constraint: constraints[0],
    constraints,
    authoredBy: rule.authored_by ?? '',
  };
}

function toStageDecision(
  decision: ApiStageDecision | null | undefined
): StageDecisionSummary | null {
  if (!decision) return null;
  return {
    decision: decision.decision,
    reason: decision.reason,
    revision: decision.publication_revision,
    decidedById: decision.decided_by_keycloak_user_id,
    decidedByName: decision.decided_by_display_name ?? null,
    decidedAt: decision.decided_at,
  };
}

// A queue row and a history row map the same way; only a history row
// carries the latest decision.
export function toTeamReviewItem(
  row: ApiTeamReviewPublication | ApiTeamReviewHistoryRow
): TeamReviewItem {
  return {
    id: row.id,
    status: row.status,
    dataProductId: row.data_product.id,
    dataProductName: row.data_product.name,
    dataspaceId: row.dataspace_id,
    assetId: row.asset_id,
    description: row.description,
    revision: row.revision,
    rules: (row.rules ?? []).map(toReviewedRule),
    policyTemplateRef: row.policy_template_ref,
    submittedById: row.drafted_by_keycloak_user_id,
    submittedByName: row.drafted_by_display_name ?? null,
    submittedAt: row.published_at,
    latestDecision:
      'team_decision' in row ? toStageDecision(row.team_decision) : null,
  };
}

export function toPendingApprovalItem(
  row: ApiPendingPublication | ApiApprovalHistoryRow
): PendingApprovalItem {
  const teamDecision = row.team_decision
    ? {
        decidedById: row.team_decision.decided_by_keycloak_user_id,
        decidedByName: row.team_decision.decided_by_display_name ?? null,
        decidedAt: row.team_decision.decided_at,
        comment: row.team_decision.comment,
      }
    : null;
  return {
    id: row.id,
    status: row.status,
    dataProductId: row.data_product.id,
    dataProductName: row.data_product.name,
    dataspaceId: row.dataspace_id,
    assetId: row.asset_id,
    policyTemplateRef: row.policy_template_ref,
    revision: row.revision,
    submittedById: row.drafted_by_keycloak_user_id ?? '',
    submittedByName: row.drafted_by_display_name ?? null,
    submittedAt: row.published_at,
    forwardedById: teamDecision?.decidedById,
    teamDecision,
    organizationDecision:
      'organization_decision' in row
        ? toStageDecision(row.organization_decision)
        : null,
  };
}

export function toHistoryPage<Row, Item>(
  page: ApiReviewHistoryPage<Row>,
  toItem: (row: Row) => Item
): ReviewHistoryPage<Item> {
  return {
    items: page.results.map(toItem),
    count: page.count,
    page: page.page,
    pageSize: page.page_size,
    statusCounts: page.status_counts ?? {},
  };
}

export function toReviewDataStructure(
  preview: ApiOrganizationReviewPreview
): ReviewDataStructure {
  return {
    domain: preview.domain,
    outputPortLocation: preview.output_port_location,
    dataStatus: preview.data_status,
    rowCount: preview.row_count,
    sizeBytes: preview.size_bytes,
    columns: preview.columns,
    columnsFromContract: preview.columns_source === 'data_contract',
  };
}

// A sample cell can be any JSON value (a number, a date string, null, a
// nested list); formatOperand shows each as the reviewer would read it.
export function toTeamReviewDataPreview(
  preview: ApiTeamReviewPreview
): TeamReviewDataPreview {
  return {
    ...toReviewDataStructure(preview),
    sampleRows:
      preview.sample_rows?.map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            value === null || value === undefined ? null : formatOperand(value),
          ])
        )
      ) ?? null,
    sampleLimit: preview.sample_limit,
    masked: preview.masked,
  };
}
