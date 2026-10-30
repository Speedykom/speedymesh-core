// The one place the review API's rows become the review screens' types. Kept
// free of React and Redux so the mapping can be tested on its own.
import type {
  ApiPendingPublication,
  ApiPolicyConstraint,
  ApiPublicationRule,
  ApiRuleType,
  ApiTeamReviewPublication,
  PendingApprovalItem,
  PolicyClauseType,
  PolicyConstraint,
  ReviewedPolicyRule,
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

export function toTeamReviewItem(
  row: ApiTeamReviewPublication
): TeamReviewItem {
  return {
    id: row.id,
    dataProductId: row.data_product.id,
    dataProductName: row.data_product.name,
    dataspaceId: row.dataspace_id,
    assetId: row.asset_id,
    description: row.description,
    revision: row.revision,
    rules: (row.rules ?? []).map(toReviewedRule),
    policyTemplateRef: row.policy_template_ref,
    submittedById: row.drafted_by_keycloak_user_id,
    submittedAt: row.published_at,
  };
}

export function toPendingApprovalItem(
  row: ApiPendingPublication
): PendingApprovalItem {
  const teamDecision = row.team_decision
    ? {
        decidedById: row.team_decision.decided_by_keycloak_user_id,
        decidedAt: row.team_decision.decided_at,
        comment: row.team_decision.comment,
      }
    : null;
  return {
    id: row.id,
    dataProductId: row.data_product.id,
    dataProductName: row.data_product.name,
    dataspaceId: row.dataspace_id,
    assetId: row.asset_id,
    policyTemplateRef: row.policy_template_ref,
    revision: row.revision,
    submittedAt: row.published_at,
    forwardedById: teamDecision?.decidedById,
    teamDecision,
  };
}
