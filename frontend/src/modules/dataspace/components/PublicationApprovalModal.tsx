import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { skipToken } from '@reduxjs/toolkit/query';
import { AlertTriangle, Check, ClipboardCheck, Info, X } from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import NotificationBanner from '@/common/components/ui/NotificationBanner';
import Tabs from '@/common/components/ui/Tabs';
import { formatDateTime } from '@/common/utils/datetime';
import { usePendingApprovalPreviewQuery } from '../dataspace-approvals';
import type { PendingApprovalItem } from '../interface';
import { HistoryStatus } from '../review-history';
import { isOwnForward, isOwnSubmission } from '../roles';
import {
  DataNotUnderReview,
  OrganizationReviewDataTab,
  ReviewDataFacts,
} from './ReviewDataPreview';
import { ReviewerLabel } from './ReviewerLabel';
import { StageDecisionDetails } from './StageDecisionDetails';

interface PublicationApprovalModalProps {
  publication: PendingApprovalItem | null;
  isOpen: boolean;
  currentUserId: string | undefined;
  // False for the drafter, for the reviewer who made the team decision on
  // this revision, and for anything no longer waiting for organization
  // review: they see it, but can't decide it (ADR §4).
  canDecide: boolean;
  onClose: () => void;
  onApprove: () => void;
  onRejectClick: () => void;
  isApproving?: boolean;
  // Why the last attempt wasn't recorded, if it wasn't.
  error?: ReactNode;
}

type ReviewTab = 'data' | 'policy';

// The organization reviewer's decision on one publication. Part 1 of
// SPEED-1297: approve or reject. Asking for changes and adding narrowing
// rules come with the revision and rules the pending row will carry
// (SPEED-1285); until then the backend would drop added rules silently, so
// there is no control for them here. A publication no longer waiting for
// organization review opens read only, with the organization's decision and
// the team decision before it.
export function PublicationApprovalModal({
  publication,
  isOpen,
  currentUserId,
  canDecide,
  onClose,
  onApprove,
  onRejectClick,
  isApproving,
  error,
}: PublicationApprovalModalProps) {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';
  const teamDecision = publication?.teamDecision ?? null;
  const isPending = publication?.status === 'pending_approval';
  const organizationDecision = publication?.organizationDecision ?? null;

  const [activeTab, setActiveTab] = useState<ReviewTab>(
    isPending ? 'data' : 'policy'
  );
  // Structure and size only: this stage never receives a row value. Only a
  // publication waiting for the organization has one, so a decided one opens
  // on Policy.
  const preview = usePendingApprovalPreviewQuery(
    isOpen && publication && isPending ? publication.id : skipToken
  );

  // Back to the opening tab whenever a different publication opens.
  useEffect(() => {
    setActiveTab(isPending ? 'data' : 'policy');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publication?.id]);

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
      isOpen={isOpen}
      onClose={onClose}
      title={publication?.dataProductName}
      subtitle={publication?.dataspaceId}
      maxWidth="640px"
      footer={
        canDecide ? (
          <>
            <Button
              variant="ghost-danger"
              icon={X}
              disabled={isApproving}
              onClick={onRejectClick}
            >
              {t('dataspace.approvals.detailModal.rejectButton')}
            </Button>
            <Button
              variant="primary"
              icon={Check}
              loading={isApproving}
              onClick={onApprove}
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
          {isPending && isOwnSubmission(publication, currentUserId) && (
            <NotificationBanner
              variant="warning"
              icon={AlertTriangle}
              title={t('dataspace.approvals.detailModal.selfDraftedTitle')}
              description={t(
                'dataspace.approvals.detailModal.selfDraftedDescription'
              )}
            />
          )}

          {isPending && isOwnForward(publication, currentUserId) && (
            <NotificationBanner
              variant="warning"
              icon={AlertTriangle}
              title={t('dataspace.approvals.detailModal.selfForwardedTitle')}
              description={t(
                'dataspace.approvals.detailModal.selfForwardedDescription'
              )}
            />
          )}

          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
            <div>
              <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
                {t('dataspace.approvals.detailModal.dataspaceLabel')}
              </dt>
              <dd className="text-gray-800">{publication.dataspaceId}</dd>
            </div>
            <div>
              <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
                {t('dataspace.approvals.detailModal.draftedByLabel')}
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
                {t('dataspace.approvals.detailModal.submittedLabel')}
              </dt>
              <dd className="text-gray-800">
                {formatDateTime(publication.submittedAt, dateLocale)}
              </dd>
            </div>
            {isPending && <ReviewDataFacts preview={preview.data} />}
          </dl>

          {!isPending && (
            <div className="flex items-center gap-2 text-[13px]">
              <span className="text-[12px] font-medium text-gray-500">
                {t('dataspace.review.history.statusLabel')}
              </span>
              <HistoryStatus stage="organization" status={publication.status} />
            </div>
          )}

          {/* A pending row can carry an earlier revision's decision (a
              request for changes): it is shown only once decided again. */}
          {!isPending && organizationDecision && (
            <StageDecisionDetails
              title={t(
                'dataspace.approvals.detailModal.organizationDecisionTitle'
              )}
              decision={organizationDecision}
              currentUserId={currentUserId}
              note={
                publication.status === 'revoked'
                  ? t('dataspace.approvals.detailModal.revokedAfterApproval')
                  : publication.status === 'dataspace_refused'
                    ? t('dataspace.approvals.detailModal.refusedAfterApproval')
                    : undefined
              }
            />
          )}

          {teamDecision ? (
            <div className="flex items-start gap-3 bg-green-50 border border-green-200 rounded-lg p-4">
              <div className="w-7 h-7 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                <ClipboardCheck className="w-3.5 h-3.5 text-green-700" />
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-[13px] font-medium text-gray-900">
                  {t('dataspace.approvals.detailModal.teamApprovedTitle')}
                </p>
                <p className="text-[12.5px] text-gray-600">
                  {t('dataspace.approvals.detailModal.teamApprovedBy')}{' '}
                  <ReviewerLabel
                    userId={teamDecision.decidedById}
                    name={teamDecision.decidedByName}
                    currentUserId={currentUserId}
                  />{' '}
                  · {formatDateTime(teamDecision.decidedAt, dateLocale)}
                </p>
                {teamDecision.comment && (
                  <div className="pt-1">
                    <p className="text-[12px] font-medium text-gray-500">
                      {t('dataspace.approvals.detailModal.teamCommentLabel')}
                    </p>
                    <p className="text-[13px] text-gray-800 whitespace-pre-line">
                      {teamDecision.comment}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <NotificationBanner
              variant="warning"
              icon={Info}
              title={t('dataspace.approvals.detailModal.teamSkippedTitle')}
              description={t(
                'dataspace.approvals.detailModal.teamSkippedDescription'
              )}
            />
          )}

          <Tabs
            tabs={tabs}
            activeKey={activeTab}
            onChange={setActiveTab}
            className="mb-0"
          />

          {activeTab === 'data' &&
            (isPending ? (
              <OrganizationReviewDataTab query={preview} />
            ) : (
              <DataNotUnderReview />
            ))}

          {/* The rules the drafter set come here with SPEED-1285; until
              then the pending row carries the policy template only. */}
          {activeTab === 'policy' && (
            <div>
              <p className="text-[12px] font-medium text-gray-500 mb-0.5">
                {t('dataspace.approvals.detailModal.policyTemplateLabel')}
              </p>
              <p className="text-[13px] text-gray-800">
                {publication.policyTemplateRef ||
                  t('dataspace.review.customPolicy')}
              </p>
            </div>
          )}

          {canDecide && (
            <p className="text-[12px] text-gray-400">
              {t('dataspace.approvals.detailModal.approveNote')}
            </p>
          )}

          {error}
        </div>
      )}
    </Modal>
  );
}
