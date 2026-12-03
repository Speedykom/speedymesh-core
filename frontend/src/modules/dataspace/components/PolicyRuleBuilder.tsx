import { useTranslation } from 'react-i18next';
import { useMemo, useState } from 'react';
import { Plus, Pencil, X, Shield } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import type {
  ConstraintLeftOperand,
  ConstraintOperator,
  CustomPolicyRule,
  OdrlAction,
  PolicyClauseType,
  PolicyConstraint,
} from '../interface';
import {
  ODRL_ACTION_LABEL_KEYS,
  CONSTRAINT_OPERAND_LABEL_KEYS,
  CONSTRAINT_OPERATOR_LABEL_KEYS,
  CONSTRAINT_OPERATOR_MAGNITUDE_LABEL_KEYS,
  MAGNITUDE_OPERANDS,
  POLICY_CLAUSE_STYLE,
  describeConstraint,
} from '../policy-utils';

export type PolicyRuleBuilderMode = 'author' | 'restrict-only';

interface PolicyRuleBuilderProps {
  rules: CustomPolicyRule[];
  onChange: (rules: CustomPolicyRule[]) => void;
  mode: PolicyRuleBuilderMode;
  currentUserId: string;
  initialTemplateName?: string;
  initialTemplateSummary?: string;
  // Without it, the "save as a template" section is hidden: templates are not
  // stored anywhere yet (ADR §5), so the publish wizard doesn't offer it.
  onProposeTemplate?: (
    name: string,
    summary: string,
    rules: CustomPolicyRule[]
  ) => { ok: true } | { ok: false; error: string };
}

// The drafter's own policy builder ('author') and the organization
// reviewer's narrowing-only builder ('restrict-only', ADR §5) share every
// interaction except: which rule types can be added, whether someone else's
// rule can be edited or removed, whether "delete all" clears every rule or
// only your own, and whether proposing a template is offered at all. Pulled
// out of PublishModal so the review flow has this to reuse once it's wired
// up there (PublicationApprovalModal only reads/comments today — plugging
// restrict-only mode into it is a follow-up, not this component's concern).
export function PolicyRuleBuilder({
  rules,
  onChange,
  mode,
  currentUserId,
  initialTemplateName = '',
  initialTemplateSummary = '',
  onProposeTemplate,
}: PolicyRuleBuilderProps) {
  const { t } = useTranslation();

  const [draftRuleType, setDraftRuleType] = useState<PolicyClauseType>(
    mode === 'restrict-only' ? 'prohibition' : 'permission'
  );
  const [draftRuleAction, setDraftRuleAction] = useState<OdrlAction>('use');
  const [draftConstraintOperand, setDraftConstraintOperand] = useState<
    ConstraintLeftOperand | ''
  >('');
  const [draftConstraintOperator, setDraftConstraintOperator] =
    useState<ConstraintOperator>('eq');
  const [draftConstraintValue, setDraftConstraintValue] = useState('');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [clearAllConfirmOpen, setClearAllConfirmOpen] = useState(false);
  const [draftTemplateName, setDraftTemplateName] =
    useState(initialTemplateName);
  const [draftTemplateSummary, setDraftTemplateSummary] = useState(
    initialTemplateSummary
  );
  const [templateSaveMessage, setTemplateSaveMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // permission grants use — in restrict-only mode the org reviewer can only
  // narrow use (prohibitions, duties), never grant it (ADR §5). What's not
  // built yet: tightening a constraint already on the drafter's own
  // permission (e.g. narrowing its dateTime window) rather than adding a
  // whole separate prohibition/duty rule — deliberately deferred until it's
  // clearer how a narrower constraint on someone else's rule should combine
  // with theirs; for now the reviewer's only lever is adding their own
  // rules alongside it.
  const clauseTypeOptions = useMemo(
    () =>
      (Object.keys(POLICY_CLAUSE_STYLE) as PolicyClauseType[])
        .map((value) => ({
          value,
          label: t(POLICY_CLAUSE_STYLE[value].labelKey),
        }))
        .filter((o) => mode === 'author' || o.value !== 'permission'),
    [t, mode]
  );

  const actionLabels: Record<OdrlAction, string> = useMemo(
    () =>
      Object.fromEntries(
        (Object.keys(ODRL_ACTION_LABEL_KEYS) as OdrlAction[]).map((value) => [
          value,
          t(ODRL_ACTION_LABEL_KEYS[value]),
        ])
      ) as Record<OdrlAction, string>,
    [t]
  );

  const actionOptions = useMemo(
    () =>
      (Object.keys(actionLabels) as OdrlAction[]).map((value) => ({
        value,
        label: actionLabels[value],
      })),
    [actionLabels]
  );

  const constraintOperandOptions = useMemo(
    () => [
      {
        value: '' as const,
        label: t('dataspace.publishModal.customRuleConstraintNoneOption'),
      },
      ...(
        Object.keys(CONSTRAINT_OPERAND_LABEL_KEYS) as ConstraintLeftOperand[]
      ).map((value) => ({
        value,
        label: t(CONSTRAINT_OPERAND_LABEL_KEYS[value]),
      })),
    ],
    [t]
  );

  // Point-in-time phrasing ("before" / "after") reads wrong against a
  // magnitude operand ("Count before 90") — swap in the magnitude-aware
  // labels for those, same as describeConstraint already does for display.
  const constraintOperatorOptions = useMemo(() => {
    const labelKeys = draftConstraintOperand
      ? MAGNITUDE_OPERANDS.has(draftConstraintOperand)
        ? CONSTRAINT_OPERATOR_MAGNITUDE_LABEL_KEYS
        : CONSTRAINT_OPERATOR_LABEL_KEYS
      : CONSTRAINT_OPERATOR_LABEL_KEYS;
    return (Object.keys(labelKeys) as ConstraintOperator[]).map((value) => ({
      value,
      label: t(labelKeys[value]),
    }));
  }, [t, draftConstraintOperand]);

  const buildDraftConstraint = (): PolicyConstraint | undefined => {
    const value = draftConstraintValue.trim();
    if (!draftConstraintOperand || !value) return undefined;
    return {
      leftOperand: draftConstraintOperand,
      operator: draftConstraintOperator,
      rightOperand: value,
    };
  };

  const resetRuleDraft = () => {
    setDraftRuleType(mode === 'restrict-only' ? 'prohibition' : 'permission');
    setDraftRuleAction('use');
    setDraftConstraintOperand('');
    setDraftConstraintOperator('eq');
    setDraftConstraintValue('');
  };

  const addOrUpdateCustomRule = () => {
    const constraint = buildDraftConstraint();
    if (editingRuleId) {
      onChange(
        rules.map((r) =>
          r.id === editingRuleId
            ? {
                ...r,
                type: draftRuleType,
                action: draftRuleAction,
                constraint,
                authoredBy: currentUserId,
              }
            : r
        )
      );
      setEditingRuleId(null);
    } else {
      onChange([
        ...rules,
        {
          id:
            typeof crypto !== 'undefined' && crypto.randomUUID
              ? crypto.randomUUID()
              : `rule-${rules.length}-${Date.now()}`,
          type: draftRuleType,
          action: draftRuleAction,
          constraint,
          authoredBy: currentUserId,
        },
      ]);
    }
    resetRuleDraft();
  };

  const startEditCustomRule = (rule: CustomPolicyRule) => {
    // Defense in depth — the edit icon is already hidden for a rule this
    // viewer didn't author when mode is restrict-only (§5: the organization
    // reviewer may add rules but never edit or delete the drafter's own).
    if (mode === 'restrict-only' && rule.authoredBy !== currentUserId) return;
    setDraftRuleType(rule.type);
    setDraftRuleAction(rule.action);
    setDraftConstraintOperand(rule.constraint?.leftOperand ?? '');
    setDraftConstraintOperator(rule.constraint?.operator ?? 'eq');
    setDraftConstraintValue(rule.constraint?.rightOperand ?? '');
    setEditingRuleId(rule.id);
  };

  const cancelEditCustomRule = () => {
    setEditingRuleId(null);
    resetRuleDraft();
  };

  const removeCustomRule = (id: string) => {
    onChange(rules.filter((r) => r.id !== id));
    if (editingRuleId === id) cancelEditCustomRule();
  };

  const clearAllRules = () => {
    onChange(
      mode === 'restrict-only'
        ? rules.filter((r) => r.authoredBy !== currentUserId)
        : []
    );
    cancelEditCustomRule();
    setClearAllConfirmOpen(false);
  };

  const proposeTemplate = () => {
    const name = draftTemplateName.trim();
    const summary = draftTemplateSummary.trim();
    if (!name || rules.length === 0 || !onProposeTemplate) return;
    const result = onProposeTemplate(name, summary, rules);
    if (!result.ok) {
      setTemplateSaveMessage({ type: 'error', text: result.error });
      return;
    }
    setDraftTemplateName('');
    setDraftTemplateSummary('');
    setTemplateSaveMessage({
      type: 'success',
      text: t('dataspace.publishModal.templateSavedToast'),
    });
  };

  // Rules the current viewer can act on ("delete all") in restrict-only
  // mode — everyone else's stay untouched (§5: never edit or delete the
  // drafter's rules).
  const clearableCount =
    mode === 'restrict-only'
      ? rules.filter((r) => r.authoredBy === currentUserId).length
      : rules.length;

  return (
    <>
      {templateSaveMessage && (
        <InlineAlert
          variant={templateSaveMessage.type}
          message={templateSaveMessage.text}
          onDismiss={() => setTemplateSaveMessage(null)}
          className="mb-4"
        />
      )}
      <div className="flex flex-col lg:flex-row gap-6 items-stretch">
        <div className="flex-1 flex flex-col rounded-[12px] border border-[#e5e7eb] p-4">
          <p className="text-xs font-medium text-[#6b7280] uppercase tracking-wider mb-3">
            {t('dataspace.publishModal.customRuleAddSectionLabel')}
          </p>
          <div className="space-y-3">
            <div>
              <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                {t('dataspace.publishModal.customRuleTypeLabel')}
              </label>
              <Dropdown
                options={clauseTypeOptions}
                value={draftRuleType}
                onChange={(v) => setDraftRuleType(v)}
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                {t('dataspace.publishModal.customRuleActionLabel')}
              </label>
              <Dropdown
                options={actionOptions}
                value={draftRuleAction}
                onChange={(v) => setDraftRuleAction(v)}
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                {t('dataspace.publishModal.customRuleConstraintFieldLabel')}
              </label>
              <Dropdown
                options={constraintOperandOptions}
                value={draftConstraintOperand}
                onChange={(v) => setDraftConstraintOperand(v)}
              />
            </div>
            {draftConstraintOperand && (
              <div className="flex gap-2">
                <div className="w-32 flex-shrink-0">
                  <label
                    className="block text-[13.5px] font-medium text-transparent mb-1.5 select-none"
                    aria-hidden="true"
                  >
                    &nbsp;
                  </label>
                  <Dropdown
                    options={constraintOperatorOptions}
                    value={draftConstraintOperator}
                    onChange={(v) => setDraftConstraintOperator(v)}
                  />
                </div>
                <Input
                  type={draftConstraintOperand === 'dateTime' ? 'date' : 'text'}
                  label={t(
                    'dataspace.publishModal.customRuleConstraintValueLabel'
                  )}
                  value={draftConstraintValue}
                  onChange={(e) => setDraftConstraintValue(e.target.value)}
                  placeholder={
                    draftConstraintOperand === 'dateTime'
                      ? undefined
                      : t(
                          'dataspace.publishModal.customRuleConstraintValuePlaceholder'
                        )
                  }
                  className="flex-1"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              {editingRuleId && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={cancelEditCustomRule}
                >
                  {t('buttons.cancel')}
                </Button>
              )}
              <Button
                variant="neutral"
                size="sm"
                onClick={addOrUpdateCustomRule}
              >
                {editingRuleId ? null : <Plus className="w-4 h-4" />}
                {editingRuleId
                  ? t('buttons.update')
                  : t('dataspace.publishModal.customRuleAddButton')}
              </Button>
            </div>
          </div>
        </div>

        <div className="flex-1 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <p className="text-xs font-medium text-[#6b7280] uppercase tracking-wider">
              {t('dataspace.publishModal.policyObligationsLabel')}
            </p>
            {clearableCount > 0 && (
              <Button
                variant="ghost-danger"
                size="xs"
                onClick={() => setClearAllConfirmOpen(true)}
              >
                {t('dataspace.publishModal.clearAllRulesButton')}
              </Button>
            )}
          </div>
          {rules.length === 0 ? (
            <div className="flex-1 min-h-[160px] rounded-[10px] border-2 border-dashed border-[#e5e7eb] flex flex-col items-center justify-center text-center p-6">
              <Shield className="w-8 h-8 text-[#d1d5db] mb-3" />
              <p className="text-sm text-[#9ca3af]">
                {t('dataspace.publishModal.customRuleEmptyState')}
              </p>
            </div>
          ) : (
            <ul className="flex-1 space-y-2">
              {rules.map((rule) => {
                const { icon: Icon, cls } = POLICY_CLAUSE_STYLE[rule.type];
                const isEditing = rule.id === editingRuleId;
                const isOwnRule = rule.authoredBy === currentUserId;
                const canEditOrRemove = mode === 'author' || isOwnRule;
                return (
                  <li
                    key={rule.id}
                    className={`flex items-start gap-2 rounded-[10px] border p-3 ${
                      isEditing
                        ? 'border-primary bg-primary-50/50'
                        : 'border-[#e5e7eb]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${cls}`}
                    />
                    <span className="flex-1 text-sm text-[#374151]">
                      <span className={`font-medium ${cls}`}>
                        {t(POLICY_CLAUSE_STYLE[rule.type].labelKey)}
                      </span>{' '}
                      {actionLabels[rule.action]}
                      {rule.constraint &&
                        ` — ${describeConstraint(rule.constraint, t)}`}
                    </span>
                    {canEditOrRemove && (
                      <>
                        <Button
                          variant="ghost"
                          size="xs"
                          icon={Pencil}
                          aria-label={t('buttons.edit')}
                          onClick={() => startEditCustomRule(rule)}
                        />
                        <Button
                          variant="ghost-danger"
                          size="xs"
                          icon={X}
                          aria-label={t(
                            'dataspace.publishModal.customRuleRemoveLabel'
                          )}
                          onClick={() => removeCustomRule(rule.id)}
                        />
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {mode === 'author' && onProposeTemplate && rules.length > 0 && (
        <div className="mt-4 pt-4 border-t border-[#e5e7eb]">
          <p className="text-xs font-medium text-[#6b7280] uppercase tracking-wider mb-3">
            {t('dataspace.publishModal.saveAsTemplateSectionLabel')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <Input
              type="text"
              label={t('dataspace.publishModal.templateNameLabel')}
              value={draftTemplateName}
              onChange={(e) => {
                setDraftTemplateName(e.target.value);
                setTemplateSaveMessage(null);
              }}
              placeholder={t('dataspace.publishModal.templateNamePlaceholder')}
            />
            <Input
              type="text"
              label={t('dataspace.publishModal.templateSummaryLabel')}
              value={draftTemplateSummary}
              onChange={(e) => setDraftTemplateSummary(e.target.value)}
              placeholder={t(
                'dataspace.publishModal.templateSummaryPlaceholder'
              )}
            />
          </div>
          <div className="flex justify-end">
            <Button
              variant="neutral"
              size="sm"
              onClick={proposeTemplate}
              disabled={!draftTemplateName.trim()}
            >
              {t('dataspace.publishModal.saveAsTemplateButton')}
            </Button>
          </div>
        </div>
      )}

      {clearAllConfirmOpen && (
        <ConfirmationModal
          variant="danger"
          title={t('dataspace.publishModal.clearAllConfirmTitle')}
          message={t('dataspace.publishModal.clearAllConfirmMessage')}
          confirmLabel={t('dataspace.publishModal.clearAllRulesButton')}
          cancelLabel={t('buttons.cancel')}
          onConfirm={clearAllRules}
          onClose={() => setClearAllConfirmOpen(false)}
        />
      )}
    </>
  );
}

export default PolicyRuleBuilder;
