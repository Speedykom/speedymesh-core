import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Ban,
  Check,
  ClipboardCheck,
  Hash,
  HardDrive,
} from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import Tabs from '@/common/components/ui/Tabs';
import { Status } from '@/common/components/ui/Status';
import NotificationBanner from '@/common/components/ui/NotificationBanner';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import type {
  Publication,
  PublicationStatus,
  PolicyClauseType,
  OdrlAction,
} from '../interface';

interface TeamPublicationReviewModalProps {
  publication: Publication | null;
  isOpen: boolean;
  onClose: () => void;
  onForward: (payload: { comment: string }) => void;
  onRejectClick: () => void;
  onRequestChangesClick: () => void;
  isForwarding?: boolean;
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

// Per the approval-authority ADR, the team reviewer only ever reviews these
// rules — reviews and can comment, but never adds, edits or removes one.
// Only the organization reviewer may add rules (narrowing use only).
const POLICY_CLAUSE_STYLE: Record<
  PolicyClauseType,
  { icon: typeof Check; cls: string }
> = {
  permission: { icon: Check, cls: 'text-primary' },
  prohibition: { icon: Ban, cls: 'text-red-600' },
  duty: { icon: ClipboardCheck, cls: 'text-amber-600' },
};

type ReviewTab = 'data' | 'policy';

export function TeamPublicationReviewModal({
  publication,
  isOpen,
  onClose,
  onForward,
  onRejectClick,
  onRequestChangesClick,
  isForwarding,
}: TeamPublicationReviewModalProps) {
  const { t, i18n } = useTranslation();
  // French's longer footer-button labels (e.g. "Transmettre à l'évaluateur
  // de l'organisation") don't reliably fit three across on one line like
  // English's do let them wrap in place instead of overflowing. English
  // keeps its original single-line layout (isFrench false -> undefined
  // className below, i.e. untouched).
  const isFrench = i18n.language === 'fr';
  const requestChangesButtonClassName = isFrench
    ? 'min-w-0 max-w-[140px] whitespace-normal text-center'
    : undefined;
  const forwardButtonClassName = isFrench
    ? 'min-w-0 max-w-[160px] whitespace-normal text-center'
    : undefined;
  const [activeTab, setActiveTab] = useState<ReviewTab>('data');
  const [comment, setComment] = useState('');

  // Reset local state only when a *different* publication opens, not on
  // every field change to this one.
  useEffect(() => {
    setActiveTab('data');
    setComment(publication?.reviewerComment ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publication?.id]);

  // No self-submitted check: a team admin's own publications skip team
  // review entirely (see TeamApprovalsView), so this never opens for one.
  const canDecide = publication?.status === 'PENDING_TEAM_REVIEW';

  const STATUS_LABEL: Record<PublicationStatus, string> = {
    PENDING_TEAM_REVIEW: t('dataspace.teamApprovals.status.awaitingReview'),
    CHANGES_REQUESTED: t('dataspace.teamApprovals.status.changesRequested'),
    PENDING_APPROVAL: t('dataspace.teamApprovals.status.awaitingReview'),
    APPROVED: t('dataspace.teamApprovals.status.approved'),
    REJECTED: t('dataspace.teamApprovals.status.rejected'),
    DATASPACE_REFUSED: t('dataspace.teamApprovals.status.refusedByDataspace'),
    REVOKED: t('dataspace.teamApprovals.status.revoked'),
  };

  const CLAUSE_TYPE_LABEL: Record<PolicyClauseType, string> = {
    permission: t('dataspace.teamApprovals.reviewModal.policyTypePermission'),
    prohibition: t('dataspace.teamApprovals.reviewModal.policyTypeProhibition'),
    duty: t('dataspace.teamApprovals.reviewModal.policyTypeDuty'),
  };

  const ACTION_LABEL: Record<OdrlAction, string> = {
    use: t('dataspace.teamApprovals.reviewModal.policyActionUse'),
    read: t('dataspace.teamApprovals.reviewModal.policyActionRead'),
    distribute: t('dataspace.teamApprovals.reviewModal.policyActionDistribute'),
    modify: t('dataspace.teamApprovals.reviewModal.policyActionModify'),
    reproduce: t('dataspace.teamApprovals.reviewModal.policyActionReproduce'),
    aggregate: t('dataspace.teamApprovals.reviewModal.policyActionAggregate'),
    anonymize: t('dataspace.teamApprovals.reviewModal.policyActionAnonymize'),
    extract: t('dataspace.teamApprovals.reviewModal.policyActionExtract'),
    transfer: t('dataspace.teamApprovals.reviewModal.policyActionTransfer'),
  };

  const tabs = [
    {
      key: 'data' as const,
      label: t('dataspace.teamApprovals.reviewModal.dataTab'),
    },
    {
      key: 'policy' as const,
      label: t('dataspace.teamApprovals.reviewModal.policyTab'),
    },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={publication?.dataProductName}
      subtitle={publication?.dataspaceName}
      maxWidth="680px"
      footer={
        canDecide ? (
          <div className="flex items-center justify-end gap-3 w-full">
            <Button variant="ghost-danger" onClick={onRejectClick}>
              {t('dataspace.teamApprovals.reviewModal.rejectButton')}
            </Button>
            <Button
              variant="ghost"
              onClick={onRequestChangesClick}
              className={requestChangesButtonClassName}
            >
              {t('dataspace.teamApprovals.reviewModal.requestChangesButton')}
            </Button>
            <Button
              variant="primary"
              loading={isForwarding}
              onClick={() => onForward({ comment })}
              className={forwardButtonClassName}
            >
              {t('dataspace.teamApprovals.reviewModal.forwardButton')}
            </Button>
          </div>
        ) : (
          <Button variant="neutral" onClick={onClose}>
            {t('dataspace.teamApprovals.reviewModal.closeButton')}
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

          <div>
            <p className="text-[12px] font-medium text-gray-500 mb-1">
              {t('dataspace.teamApprovals.reviewModal.domainLabel')}
            </p>
            <p className="text-[13px] text-gray-800">
              {publication.dataProductDomain}
            </p>
          </div>

          {publication.status === 'REJECTED' && publication.rejectedReason && (
            <NotificationBanner
              variant="danger"
              icon={AlertTriangle}
              title={t('dataspace.teamApprovals.reviewModal.rejectedTitle')}
              description={publication.rejectedReason}
            />
          )}

          {publication.status === 'CHANGES_REQUESTED' &&
            publication.changesRequestedReason && (
              <NotificationBanner
                variant="warning"
                icon={AlertTriangle}
                title={t(
                  'dataspace.teamApprovals.reviewModal.changesRequestedTitle'
                )}
                description={publication.changesRequestedReason}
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
              {(() => {
                const preview = publication.samplePreview;
                if (!preview) return null;
                return (
                  <>
                    <div className="flex items-center gap-6">
                      <div>
                        <p className="flex items-center gap-1.5 text-[15px] font-semibold text-gray-900">
                          <Hash className="w-3.5 h-3.5 text-gray-400" />
                          {preview.rowCount.toLocaleString()}
                        </p>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {t(
                            'dataspace.teamApprovals.reviewModal.recordsLabel'
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="flex items-center gap-1.5 text-[15px] font-semibold text-gray-900">
                          <HardDrive className="w-3.5 h-3.5 text-gray-400" />
                          {preview.sizeLabel}
                        </p>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {t('dataspace.teamApprovals.reviewModal.sizeLabel')}
                        </p>
                      </div>
                    </div>

                    <div className="border border-gray-200 rounded-lg overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="bg-gray-50 border-b border-gray-200">
                            {preview.columns.map((col) => (
                              <th
                                key={col.key}
                                className="px-3 py-2 text-[11.5px] font-medium text-gray-500 whitespace-nowrap"
                              >
                                {col.key}
                                <span className="ml-1 text-gray-400 font-normal">
                                  {col.type}
                                </span>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {preview.rows.map((row, i) => (
                            <tr
                              key={i}
                              className="border-b border-gray-100 last:border-0"
                            >
                              {preview.columns.map((col) => (
                                <td
                                  key={col.key}
                                  className="px-3 py-2 text-[12.5px] text-gray-700 whitespace-nowrap"
                                >
                                  {row[col.key]}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-[12px] text-gray-400">
                      {t('dataspace.teamApprovals.reviewModal.sampleNote')}
                    </p>
                  </>
                );
              })()}
              {!publication.samplePreview && (
                <p className="text-[13px] text-gray-400 italic">
                  {t('dataspace.teamApprovals.reviewModal.noPreview')}
                </p>
              )}
            </div>
          )}

          {activeTab === 'policy' && (
            <div className="space-y-4">
              <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">
                {t('dataspace.teamApprovals.reviewModal.policyRulesLabel')}
              </p>
              {publication.customPolicyRules &&
              publication.customPolicyRules.length > 0 ? (
                <ul className="space-y-2">
                  {publication.customPolicyRules.map((rule) => {
                    const { icon: Icon, cls } = POLICY_CLAUSE_STYLE[rule.type];
                    return (
                      <li
                        key={rule.id}
                        className="flex items-start gap-2 rounded-lg border border-gray-200 p-3"
                      >
                        <Icon
                          className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${cls}`}
                        />
                        <span className="flex-1 text-[12.5px] text-gray-700">
                          <span className={`font-medium ${cls}`}>
                            {CLAUSE_TYPE_LABEL[rule.type]}
                          </span>{' '}
                          {ACTION_LABEL[rule.action]}
                          {rule.constraint && ` — ${rule.constraint}`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-[13px] text-gray-400 italic">
                  {t('dataspace.teamApprovals.reviewModal.noPolicyRules')}
                </p>
              )}
            </div>
          )}

          {/* Unscoped from either tab — the modal can open on Data, and
              forwarding is reachable from there without ever switching to
              Policy, so this can't be easy to miss or forward past. */}
          {canDecide && (
            <Textarea
              label={t(
                'dataspace.teamApprovals.reviewModal.reviewerCommentLabel'
              )}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={3}
              hint={t(
                'dataspace.teamApprovals.reviewModal.reviewerCommentHint'
              )}
            />
          )}
          {!canDecide && comment && (
            <div>
              <p className="text-[12px] font-medium text-gray-500 mb-1">
                {t('dataspace.teamApprovals.reviewModal.reviewerCommentLabel')}
              </p>
              <p className="text-[13px] text-gray-800 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2.5 leading-relaxed">
                {comment}
              </p>
            </div>
          )}

          {canDecide && (
            <p className="text-[12px] text-gray-400 pt-1">
              {t('dataspace.teamApprovals.reviewModal.forwardNote')}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
