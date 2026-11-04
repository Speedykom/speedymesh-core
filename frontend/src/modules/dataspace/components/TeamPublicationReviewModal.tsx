import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { skipToken } from '@reduxjs/toolkit/query';
import { AlertTriangle, Check, X, Pencil } from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import NotificationBanner from '@/common/components/ui/NotificationBanner';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import Tabs from '@/common/components/ui/Tabs';
import { formatDateTime } from '@/common/utils/datetime';
import { useTeamReviewPreviewQuery } from '../dataspace-approvals';
import type { TeamReviewItem } from '../interface';
import { HistoryStatus } from '../review-history';
import {
  DataNotUnderReview,
  ReviewDataFacts,
  TeamReviewDataTab,
} from './ReviewDataPreview';
import { ReviewedRuleList } from './ReviewedRuleList';
import { ReviewerLabel } from './ReviewerLabel';
import { StageDecisionDetails } from './StageDecisionDetails';

// The comment travels with whichever decision the reviewer picks: it is for
// the organization reviewer, whether the team approves, asks for changes or
// rejects.
interface TeamDecisionPayload {
  comment: string;
}

interface TeamPublicationReviewModalProps {
  publication: TeamReviewItem | null;
  isOpen: boolean;
  currentUserId: string | undefined;
  // False for the reviewer's own draft, while who they are is still
  // loading, and for anything no longer waiting for team review: they see
  // it, but can't decide it.
  canDecide: boolean;
  isOwnDraft: boolean;
  onClose: () => void;
  onApprove: (payload: TeamDecisionPayload) => void;
  onRejectClick: (payload: TeamDecisionPayload) => void;
  onRequestChangesClick: (payload: TeamDecisionPayload) => void;
  isApproving?: boolean;
  // Why the last attempt wasn't recorded, if it wasn't.
  error?: ReactNode;
}

type ReviewTab = 'data' | 'policy';

// What became of a publication after the team's decision, or without one.
function useAfterTeamDecisionNote(publication: TeamReviewItem | null) {
  const { t } = useTranslation();
  if (!publication) return undefined;
  const { status, latestDecision } = publication;
  if (!latestDecision) {
    return status === 'withdrawn'
      ? t('dataspace.teamApprovals.reviewModal.withdrawnBeforeDecision')
      : undefined;
  }
  if (status === 'withdrawn') {
    return t('dataspace.teamApprovals.reviewModal.after.withdrawn');
  }
  if (latestDecision.decision !== 'approved') return undefined;
  switch (status) {
    case 'pending_approval':
    case 'approved':
    case 'changes_requested':
    case 'dataspace_refused':
    case 'rejected':
    case 'revoked':
      return t(`dataspace.teamApprovals.reviewModal.after.${status}`);
    default:
      return undefined;
  }
}

// Per the approval-authority ADR §3, the team reviewer reviews the rules and
// can comment, but never adds, edits or removes one. A publication no longer
// waiting for team review opens read only, with the team's decision on it.
export function TeamPublicationReviewModal({
  publication,
  isOpen,
  currentUserId,
  canDecide,
  isOwnDraft,
  onClose,
  onApprove,
  onRejectClick,
  onRequestChangesClick,
  isApproving,
  error,
}: TeamPublicationReviewModalProps) {
  const { t, i18n } = useTranslation();
  const isPending = publication?.status === 'pending_team_review';
  const afterNote = useAfterTeamDecisionNote(publication);
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';
  // French's longer footer-button labels don't reliably fit three across on
  // one line like English's do; let them wrap in place instead.
  const wrapClassName =
    i18n.language === 'fr'
      ? 'min-w-0 max-w-[150px] whitespace-normal text-center'
      : undefined;
  const [comment, setComment] = useState('');
  const [activeTab, setActiveTab] = useState<ReviewTab>(
    isPending ? 'data' : 'policy'
  );
  // Fetched once a publication waiting for the team opens; the domain and
  // output port above the tabs come from it too. A decided one has no
  // preview, so it opens on Policy.
  const preview = useTeamReviewPreviewQuery(
    isOpen && publication && isPending ? publication.id : skipToken
  );

  // Reset only when a *different* publication opens, so a cancelled reject or
  // request-changes step comes back to the comment and tab already chosen.
  useEffect(() => {
    setComment('');
    setActiveTab(isPending ? 'data' : 'policy');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publication?.id]);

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
      subtitle={publication?.dataspaceId}
      maxWidth="680px"
      footer={
        canDecide ? (
          <div className="flex items-center justify-end gap-3 w-full">
            <Button
              variant="ghost-danger"
              icon={X}
              disabled={isApproving}
              onClick={() => onRejectClick({ comment })}
            >
              {t('dataspace.teamApprovals.reviewModal.rejectButton')}
            </Button>
            <Button
              variant="ghost"
              icon={Pencil}
              disabled={isApproving}
              onClick={() => onRequestChangesClick({ comment })}
              className={wrapClassName}
            >
              {t('dataspace.teamApprovals.reviewModal.requestChangesButton')}
            </Button>
            <Button
              variant="primary"
              icon={Check}
              loading={isApproving}
              onClick={() => onApprove({ comment })}
              className={wrapClassName}
            >
              {t('dataspace.teamApprovals.reviewModal.approveButton')}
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
          {isPending && isOwnDraft && (
            <NotificationBanner
              variant="warning"
              icon={AlertTriangle}
              title={t('dataspace.teamApprovals.reviewModal.ownDraftTitle')}
              description={t(
                'dataspace.teamApprovals.reviewModal.ownDraftDescription'
              )}
            />
          )}

          {!isPending && (
            <div className="flex items-center gap-2 text-[13px]">
              <span className="text-[12px] font-medium text-gray-500">
                {t('dataspace.review.history.statusLabel')}
              </span>
              <HistoryStatus stage="team" status={publication.status} />
            </div>
          )}

          {!isPending &&
            (publication.latestDecision ? (
              <StageDecisionDetails
                title={t(
                  'dataspace.teamApprovals.reviewModal.teamDecisionTitle'
                )}
                decision={publication.latestDecision}
                currentUserId={currentUserId}
                note={afterNote}
              />
            ) : (
              afterNote && (
                <p className="text-[12.5px] text-gray-600">{afterNote}</p>
              )
            ))}

          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
            <div>
              <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
                {t('dataspace.teamApprovals.reviewModal.revisionLabel')}
              </dt>
              <dd className="text-gray-800">{publication.revision}</dd>
            </div>
            <div>
              <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
                {t('dataspace.teamApprovals.reviewModal.draftedByLabel')}
              </dt>
              <dd className="text-gray-800">
                <ReviewerLabel
                  userId={publication.submittedById}
                  name={publication.submittedByName}
                  currentUserId={currentUserId}
                />
              </dd>
            </div>
            <div>
              <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
                {t('dataspace.teamApprovals.reviewModal.submittedLabel')}
              </dt>
              <dd className="text-gray-800">
                {formatDateTime(publication.submittedAt, dateLocale)}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
                {t('dataspace.teamApprovals.reviewModal.policyTemplateLabel')}
              </dt>
              <dd className="text-gray-800">
                {publication.policyTemplateRef ||
                  t('dataspace.review.customPolicy')}
              </dd>
            </div>
            {isPending && <ReviewDataFacts preview={preview.data} />}
          </dl>

          <div>
            <p className="text-[12px] font-medium text-gray-500 mb-1">
              {t('dataspace.teamApprovals.reviewModal.descriptionLabel')}
            </p>
            <p className="text-[13.5px] text-gray-700 leading-relaxed whitespace-pre-line">
              {publication.description ||
                t('dataspace.teamApprovals.reviewModal.noDescription')}
            </p>
          </div>

          <Tabs
            tabs={tabs}
            activeKey={activeTab}
            onChange={setActiveTab}
            className="mb-0"
          />

          {activeTab === 'data' &&
            (isPending ? (
              <TeamReviewDataTab query={preview} />
            ) : (
              <DataNotUnderReview />
            ))}

          {activeTab === 'policy' && (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">
                {t('dataspace.teamApprovals.reviewModal.policyRulesLabel')}
              </p>
              <ReviewedRuleList rules={publication.rules} />
            </div>
          )}

          {canDecide && (
            <>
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
              <p className="text-[12px] text-gray-400">
                {t('dataspace.teamApprovals.reviewModal.approveNote')}
              </p>
            </>
          )}

          {error}
        </div>
      )}
    </Modal>
  );
}
