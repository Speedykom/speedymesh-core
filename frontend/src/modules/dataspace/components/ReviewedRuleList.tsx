import { useTranslation } from 'react-i18next';
import { CircleHelp } from 'lucide-react';
import type { PolicyConstraint, ReviewedPolicyRule } from '../interface';
import {
  CONSTRAINT_OPERAND_LABEL_KEYS,
  CONSTRAINT_OPERATOR_LABEL_KEYS,
  ODRL_ACTION_LABEL_KEYS,
  POLICY_CLAUSE_STYLE,
  describeConstraint,
} from '../policy-utils';

interface ReviewedRuleListProps {
  rules: ReviewedPolicyRule[];
}

// A rule type the screen doesn't know yet still gets a row, with what the
// API sent, rather than a blank line or a broken modal.
const UNKNOWN_RULE_STYLE = {
  icon: CircleHelp,
  cls: 'text-gray-500',
};

const has = (record: object, key: string) =>
  Object.prototype.hasOwnProperty.call(record, key);

// A publication's rules, read only. Reviewers review rules, they never edit
// the drafter's (ADR §3, §5), so there is no control here at all.
export function ReviewedRuleList({ rules }: ReviewedRuleListProps) {
  const { t } = useTranslation();

  if (rules.length === 0) {
    return (
      <p className="text-[13px] text-gray-400 italic">
        {t('dataspace.review.noPolicyRules')}
      </p>
    );
  }

  const actionLabel = (action: string) =>
    has(ODRL_ACTION_LABEL_KEYS, action)
      ? t(
          ODRL_ACTION_LABEL_KEYS[action as keyof typeof ODRL_ACTION_LABEL_KEYS]
        ).toLowerCase()
      : action;

  // The shared wording when the operand and operator are known, otherwise
  // the raw triple, so nothing the drafter wrote is hidden from the reviewer.
  const constraintLabel = (constraint: PolicyConstraint) =>
    has(CONSTRAINT_OPERAND_LABEL_KEYS, constraint.leftOperand) &&
    has(CONSTRAINT_OPERATOR_LABEL_KEYS, constraint.operator)
      ? describeConstraint(constraint, t)
      : `${constraint.leftOperand} ${constraint.operator} ${constraint.rightOperand}`;

  return (
    <ul className="space-y-2">
      {rules.map((rule) => {
        const style = rule.type
          ? POLICY_CLAUSE_STYLE[rule.type]
          : UNKNOWN_RULE_STYLE;
        const Icon = style.icon;
        const typeLabel = rule.type
          ? t(POLICY_CLAUSE_STYLE[rule.type].labelKey)
          : t('dataspace.review.unknownRuleType', { type: rule.rawType });
        const constraints = rule.constraints.map(constraintLabel).join(', ');
        return (
          <li
            key={rule.id}
            className="flex items-start gap-2 rounded-lg border border-gray-200 p-3"
          >
            <Icon className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${style.cls}`} />
            <span className="flex-1 text-[12.5px] text-gray-700 break-words min-w-0">
              <span className={`font-medium ${style.cls}`}>{typeLabel}</span>{' '}
              {actionLabel(rule.action)}
              {constraints && ` — ${constraints}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
