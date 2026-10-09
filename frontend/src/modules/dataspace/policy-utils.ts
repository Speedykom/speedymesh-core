import { Check, Ban, ClipboardCheck } from 'lucide-react';
import type {
  ConstraintLeftOperand,
  ConstraintOperator,
  CustomPolicyRule,
  OdrlAction,
  PolicyClauseType,
  PolicyConstraint,
} from './interface';

type T = (key: string, options?: Record<string, unknown>) => string;

// The single source for how a rule's type is labeled and styled, used by
// every screen that shows one: the wizard's builder and template preview,
// the approval modal, the catalogue asset detail page, the publication
// detail page, and the team review modal. Labels are the plain-language
// form (May / Must not / Must) everywhere, including the builder itself —
// the ODRL terms (permission/prohibition/duty, duty mapped to obligation on
// the wire) stay in the data model and the type names, never surfaced as UI
// copy, so the same rule always reads the same regardless of who's looking
// at it or where.
export const POLICY_CLAUSE_STYLE: Record<
  PolicyClauseType,
  { icon: typeof Check; cls: string; labelKey: string }
> = {
  permission: {
    icon: Check,
    cls: 'text-primary',
    labelKey: 'dataspace.policy.clauseMay',
  },
  prohibition: {
    icon: Ban,
    cls: 'text-red-600',
    labelKey: 'dataspace.policy.clauseMustNot',
  },
  duty: {
    icon: ClipboardCheck,
    cls: 'text-amber-600',
    labelKey: 'dataspace.policy.clauseMust',
  },
};

// Shared with the custom policy builder (PublishModal) so a rule reads the
// same way wherever a policy is displayed — the template preview, the
// approval modal, the catalogue asset detail page and the publication
// detail page all render rules built from this vocabulary.
export const ODRL_ACTION_LABEL_KEYS: Record<OdrlAction, string> = {
  use: 'dataspace.publishModal.policyActionUse',
  read: 'dataspace.publishModal.policyActionRead',
  distribute: 'dataspace.publishModal.policyActionDistribute',
  modify: 'dataspace.publishModal.policyActionModify',
  reproduce: 'dataspace.publishModal.policyActionReproduce',
  aggregate: 'dataspace.publishModal.policyActionAggregate',
  anonymize: 'dataspace.publishModal.policyActionAnonymize',
  extract: 'dataspace.publishModal.policyActionExtract',
  transfer: 'dataspace.publishModal.policyActionTransfer',
  delete: 'dataspace.publishModal.policyActionDelete',
  inform: 'dataspace.publishModal.policyActionInform',
  attribute: 'dataspace.publishModal.policyActionAttribute',
};

export const CONSTRAINT_OPERAND_LABEL_KEYS: Record<
  ConstraintLeftOperand,
  string
> = {
  purpose: 'dataspace.publishModal.constraintOperandPurpose',
  spatial: 'dataspace.publishModal.constraintOperandSpatial',
  dateTime: 'dataspace.publishModal.constraintOperandDateTime',
  elapsedTime: 'dataspace.publishModal.constraintOperandElapsedTime',
  count: 'dataspace.publishModal.constraintOperandCount',
};

// "before"/"on or before" reads fine against a date ("Date/time before
// 2026-12-31") but not against a magnitude ("Duration before P2D") — the
// latter needs "less than"/"at most" phrasing instead. Picked per operand in
// describeConstraint, not per operator, since the operand is what decides
// whether the value is a point in time or a quantity.
export const CONSTRAINT_OPERATOR_LABEL_KEYS: Record<
  ConstraintOperator,
  string
> = {
  eq: 'dataspace.publishModal.constraintOperatorEq',
  neq: 'dataspace.publishModal.constraintOperatorNeq',
  lt: 'dataspace.publishModal.constraintOperatorLt',
  lteq: 'dataspace.publishModal.constraintOperatorLteq',
  gt: 'dataspace.publishModal.constraintOperatorGt',
  gteq: 'dataspace.publishModal.constraintOperatorGteq',
};

export const CONSTRAINT_OPERATOR_MAGNITUDE_LABEL_KEYS: Record<
  ConstraintOperator,
  string
> = {
  eq: 'dataspace.publishModal.constraintOperatorEq',
  neq: 'dataspace.publishModal.constraintOperatorNeq',
  lt: 'dataspace.publishModal.constraintOperatorMagnitudeLt',
  lteq: 'dataspace.publishModal.constraintOperatorMagnitudeLteq',
  gt: 'dataspace.publishModal.constraintOperatorMagnitudeGt',
  gteq: 'dataspace.publishModal.constraintOperatorMagnitudeGteq',
};

// Exported so PolicyRuleBuilder's operator dropdown can offer the same
// magnitude-aware wording this describes rules with — otherwise "before" /
// "after" (point-in-time phrasing) would be offered for a count or
// duration operand too, which reads wrong ("Purpose before 90").
export const MAGNITUDE_OPERANDS = new Set<ConstraintLeftOperand>([
  'elapsedTime',
  'count',
]);

// Parses the subset of ISO 8601 durations this builder can produce
// (years/months/weeks/days — no time-of-day component) into a plain-language
// span, e.g. "P90D" -> "90 days". Falls back to the raw value for anything
// else, rather than guessing.
const ISO_DURATION = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/;

function humanizeDuration(value: string, t: T): string {
  const match = ISO_DURATION.exec(value);
  if (!match || !match.slice(1).some(Boolean)) return value;
  const [, years, months, weeks, days] = match;
  const parts: string[] = [];
  if (years) {
    parts.push(t('dataspace.policy.durationYear', { count: Number(years) }));
  }
  if (months) {
    parts.push(t('dataspace.policy.durationMonth', { count: Number(months) }));
  }
  if (weeks) {
    parts.push(t('dataspace.policy.durationWeek', { count: Number(weeks) }));
  }
  if (days) {
    parts.push(t('dataspace.policy.durationDay', { count: Number(days) }));
  }
  return parts.join(' ');
}

export function describeConstraint(constraint: PolicyConstraint, t: T): string {
  const isMagnitude = MAGNITUDE_OPERANDS.has(constraint.leftOperand);
  const operatorKeys = isMagnitude
    ? CONSTRAINT_OPERATOR_MAGNITUDE_LABEL_KEYS
    : CONSTRAINT_OPERATOR_LABEL_KEYS;
  const value =
    constraint.leftOperand === 'elapsedTime'
      ? humanizeDuration(constraint.rightOperand, t)
      : constraint.rightOperand;
  return [
    t(CONSTRAINT_OPERAND_LABEL_KEYS[constraint.leftOperand]),
    t(operatorKeys[constraint.operator]),
    value,
  ].join(' ');
}

// Generates the same "use the data — within EU only" style description
// wherever a rule is shown, instead of storing prose text that drifts out of
// sync with the rule's actual (type, action, constraint) once it's edited —
// see PublishModal's editSelectedAsCustom for why that used to lose meaning.
export function describeRule(rule: CustomPolicyRule, t: T): string {
  const action = t(ODRL_ACTION_LABEL_KEYS[rule.action]).toLowerCase();
  const base = t('dataspace.policy.ruleAction', { action });
  return rule.constraint
    ? `${base} — ${describeConstraint(rule.constraint, t)}`
    : base;
}
