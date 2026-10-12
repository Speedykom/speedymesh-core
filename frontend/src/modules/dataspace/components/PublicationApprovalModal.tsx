import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ClipboardCheck,
  Hash,
  HardDrive,
  X,
  Check,
} from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import Tabs from '@/common/components/ui/Tabs';
import { Status } from '@/common/components/ui/Status';
import NotificationBanner from '@/common/components/ui/NotificationBanner';
import type {
  Publication,
  PublicationStatus,
  PolicyTemplate,
  CustomPolicyRule,
} from '../interface';
import { useCurrentUserId } from '../hooks';
import { canReviewSubmission, isOwnForward, isOwnSubmission } from '../roles';
import { POLICY_CLAUSE_STYLE, describeRule } from '../policy-utils';
import PolicyRuleBuilder from './PolicyRuleBuilder';

interface PublicationApprovalModalProps {
  publication: Publication | null;
  policy: PolicyTemplate | undefined;
  onClose: () => void;
  onApprove: (payload: { addedRules: CustomPolicyRule[] }) => void;
  onRejectClick: () => void;
  isApproving?: boolean;
}

const STATUS_META: Record<PublicationStatus, string> = {
  PENDING_TEAM_REVIEW: 'pending',
  CHANGES_REQUESTED: 'deprecated',
  PENDING_APPROVAL: 'pending',
  APPROVED: 'approved',
  REJECTED: 'denied',
  DATASPACE_REFUSED: 'denied',
  REVOKED: 'revoked',
};

const TYPE_COLOR: Record<string, string> = {
  string: 'text-gray-500',
  datetime: 'text-amber-600',
  bool: 'text-amber-600',
  int: 'text-blue-600',
  float: 'text-blue-600',
};

type ReviewTab = 'data' | 'policy';

export function PublicationApprovalModal({
  publication,
  policy,
  onClose,
  onApprove,
  onRejectClick,
  isApproving,
}: PublicationApprovalModalProps) {
  const { t } = useTranslation();
  const currentUserId = useCurrentUserId();
  // Neither case is a display bug: the drafter and the team reviewer who
  // forwarded it are both excluded, per the approval-authority ADR §4 — the
  // organization reviewer must be neither. Compared by user ID, never name.
  const isSelfSubmitted = isOwnSubmission(publication, currentUserId);
  const isSelfForwarded =
    !isSelfSubmitted && isOwnForward(publication, currentUserId);
  const canDecide =
    publication?.status === 'PENDING_APPROVAL' &&
    canReviewSubmission(publication, currentUserId);

  const [activeTab, setActiveTab] = useState<ReviewTab>('data');
  // Starts from the drafter's own rules (or the template's, if the
  // publication hasn't recorded its own yet) and PolicyRuleBuilder's
  // restrict-only mode keeps them read-only, telling them apart from the
  // organization reviewer's own additions by authoredBy (ADR §5) — one
  // array, not two, so approve just submits whatever this ends up holding.
  const [rules, setRules] = useState<CustomPolicyRule[]>([]);
  // The policy tab opens on the read-only list; the reviewer opts into the
  // add-rule form rather than seeing it unconditionally every time.
  const [isEditingPolicy, setIsEditingPolicy] = useState(false);

  // Reset local state only when a *different* publication opens, not on
  // every field change to this one.
  useEffect(() => {
    setActiveTab('data');
    setRules(publication?.customPolicyRules ?? policy?.clauses ?? []);
    setIsEditingPolicy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publication?.id]);

  const STATUS_LABEL: Record<PublicationStatus, string> = {
    PENDING_TEAM_REVIEW: t('dataspace.approvals.status.awaitingReview'),
    CHANGES_REQUESTED: t('dataspace.approvals.status.changesRequested'),
    PENDING_APPROVAL: t('dataspace.approvals.status.awaitingReview'),
    APPROVED: t('dataspace.approvals.status.approved'),
    REJECTED: t('dataspace.approvals.status.rejected'),
    DATASPACE_REFUSED: t('dataspace.approvals.status.refusedByDataspace'),
    REVOKED: t('dataspace.approvals.status.revoked'),
  };

  const tabs = [
    {
      key: 'data' as const,
      label: t('dataspace.approvals.detailModal.dataTab'),
    },
    {
      key: 'policy' as const,
      label: t('dataspace.approvals.detailModal.policyTab'),
    },
  ];

  return (
    <Modal
      isOpen={!!publication}
      onClose={onClose}
      title={publication?.dataProductName}
      subtitle={publication?.dataspaceName}
      maxWidth="680px"
      footer={
        canDecide ? (
          <>
            <Button variant="ghost-danger" icon={X} onClick={onRejectClick}>
              {t('dataspace.approvals.detailModal.rejectButton')}
            </Button>
            <Button
              variant="primary"
              icon={Check}
              loading={isApproving}
              onClick={() =>
                onApprove({
                  addedRules: rules.filter(
                    (r) => r.authoredBy === currentUserId
                  ),
                })
              }
            >
              {t('dataspace.approvals.detailModal.approveButton')}
            </Button>
          </>
        ) : (
          <Button variant="neutral" onClick={onClose}>
            {t('dataspace.approvals.detailModal.closeButton')}
          </Button>
        )
      }
    >
      {publication && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <Status
              status={STATUS_META[publication.status]}
              label={STATUS_LABEL[publication.status]}
            />
            <span className="text-[12.5px] font-mono text-gray-500 truncate">
              {publication.outputPort}
            </span>
          </div>

          <p className="text-[13.5px] text-gray-700 leading-relaxed">
            {publication.description}
          </p>

          {publication.reviewerComment && (
            <div className="flex items-start gap-3 bg-green-50 border border-green-200 rounded-lg p-4">
              <div className="w-7 h-7 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                <ClipboardCheck className="w-3.5 h-3.5 text-green-700" />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-gray-900">
                  {publication.forwardedBy
                    ? t('dataspace.approvals.detailModal.noteFrom', {
                        name: publication.forwardedBy,
                      })
                    : t('dataspace.approvals.detailModal.noteFromTeamReviewer')}
                </p>
                <p className="text-[12.5px] text-gray-600 mt-0.5">
                  {publication.reviewerComment}
                </p>
              </div>
            </div>
          )}

          {publication.status === 'REJECTED' && publication.rejectedReason && (
            <NotificationBanner
              variant="danger"
              icon={AlertTriangle}
              title={t('dataspace.approvals.detailModal.rejectedTitle')}
              description={publication.rejectedReason}
            />
          )}

          {isSelfSubmitted && publication.status === 'PENDING_APPROVAL' && (
            <NotificationBanner
              variant="warning"
              icon={AlertTriangle}
              title={t('dataspace.approvals.detailModal.selfSubmittedTitle')}
              description={t(
                'dataspace.approvals.detailModal.selfSubmittedDescription'
              )}
            />
          )}

          {isSelfForwarded && publication.status === 'PENDING_APPROVAL' && (
            <NotificationBanner
              variant="warning"
              icon={AlertTriangle}
              title={t('dataspace.approvals.detailModal.selfForwardedTitle')}
              description={t(
                'dataspace.approvals.detailModal.selfForwardedDescription'
              )}
            />
          )}

          <Tabs
            tabs={tabs}
            activeKey={activeTab}
            onChange={setActiveTab}
            className="mb-0"
          />

          {activeTab === 'data' && (
            <div className="space-y-3">
              {publication.schemaPreview ? (
                <>
                  <div className="flex items-center gap-6">
                    <div>
                      <p className="flex items-center gap-1.5 text-[15px] font-semibold text-gray-900">
                        <Hash className="w-3.5 h-3.5 text-gray-400" />
                        {publication.schemaPreview.rowCount.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {t('dataspace.approvals.detailModal.recordsLabel')}
                      </p>
                    </div>
                    <div>
                      <p className="flex items-center gap-1.5 text-[15px] font-semibold text-gray-900">
                        <HardDrive className="w-3.5 h-3.5 text-gray-400" />
                        {publication.schemaPreview.sizeLabel}
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {t('dataspace.approvals.detailModal.sizeLabel')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {publication.schemaPreview.columns.map((col) => (
                      <span
                        key={col.key}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-[12.5px]"
                      >
                        <span className="font-medium text-gray-800">
                          {col.key}
                        </span>
                        <span
                          className={TYPE_COLOR[col.type] ?? 'text-gray-500'}
                        >
                          {col.type}
                        </span>
                      </span>
                    ))}
                  </div>

                  <p className="text-[12px] text-gray-400">
                    {t('dataspace.approvals.detailModal.schemaOnlyNote')}
                  </p>
                </>
              ) : (
                <p className="text-[13px] text-gray-400 italic">
                  {t('dataspace.approvals.detailModal.noSchemaPreview')}
                </p>
              )}
            </div>
          )}

          {activeTab === 'policy' && (
            <div className="space-y-4">
              {policy && (
                <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                  {t('dataspace.approvals.detailModal.policyHeading', {
                    policyName: policy.name,
                  })}
                </p>
              )}
              {canDecide && isEditingPolicy ? (
                <PolicyRuleBuilder
                  rules={rules}
                  onChange={setRules}
                  mode="restrict-only"
                  // canDecide already requires a known ID.
                  currentUserId={currentUserId ?? ''}
                  onProposeTemplate={() => ({
                    ok: false,
                    error: '',
                  })}
                />
              ) : (
                <>
                  {rules.length > 0 ? (
                    <ul className="space-y-2 bg-gray-50 border border-gray-200 rounded-lg p-3">
                      {rules.map((rule) => {
                        const { icon: Icon, cls } =
                          POLICY_CLAUSE_STYLE[rule.type];
                        return (
                          <li
                            key={rule.id}
                            className="flex items-start gap-2 text-[13px] text-gray-700"
                          >
                            <Icon
                              className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${cls}`}
                            />
                            <span>
                              <span className="font-medium">
                                {t(POLICY_CLAUSE_STYLE[rule.type].labelKey)}
                              </span>{' '}
                              {describeRule(rule, t)}
                              {rule.authoredBy !== 'system' &&
                                rule.authoredBy !==
                                  publication.submittedById && (
                                  <span className="text-gray-400">
                                    {' '}
                                    ·{' '}
                                    {t(
                                      'dataspace.approvals.detailModal.addedByReviewer'
                                    )}
                                  </span>
                                )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-[13px] text-gray-400 italic">
                      {t('dataspace.approvals.detailModal.noPolicyRules')}
                    </p>
                  )}
                  {canDecide && (
                    <div className="flex justify-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setIsEditingPolicy(true)}
                      >
                        {t(
                          'dataspace.approvals.detailModal.addRestrictingRuleButton'
                        )}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
