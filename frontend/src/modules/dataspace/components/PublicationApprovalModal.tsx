import { useTranslation } from 'react-i18next';
import { AlertTriangle, Check, Ban, ClipboardCheck } from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import { Status } from '@/common/components/ui/Status';
import NotificationBanner from '@/common/components/ui/NotificationBanner';
import type {
  Publication,
  PublicationStatus,
  PolicyTemplate,
} from '../interface';
import { useCurrentUserName } from '../hooks';

interface PublicationApprovalModalProps {
  publication: Publication | null;
  policy: PolicyTemplate | undefined;
  onClose: () => void;
  onApprove: () => void;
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

export function PublicationApprovalModal({
  publication,
  policy,
  onClose,
  onApprove,
  onRejectClick,
  isApproving,
}: PublicationApprovalModalProps) {
  const { t } = useTranslation();
  const currentUser = useCurrentUserName();
  const isSelfSubmitted = publication?.submittedBy === currentUser;
  const canDecide =
    publication?.status === 'PENDING_APPROVAL' && !isSelfSubmitted;

  const STATUS_LABEL: Record<PublicationStatus, string> = {
    PENDING_TEAM_REVIEW: t('dataspace.approvals.status.awaitingReview'),
    CHANGES_REQUESTED: t('dataspace.approvals.status.changesRequested'),
    PENDING_APPROVAL: t('dataspace.approvals.status.awaitingReview'),
    APPROVED: t('dataspace.approvals.status.approved'),
    REJECTED: t('dataspace.approvals.status.rejected'),
    DATASPACE_REFUSED: t('dataspace.approvals.status.refusedByDataspace'),
    REVOKED: t('dataspace.approvals.status.revoked'),
  };
  const CLAUSE_STYLE: Record<
    PolicyTemplate['clauses'][number]['type'],
    { icon: typeof Check; label: string }
  > = {
    permission: {
      icon: Check,
      label: t('dataspace.approvals.detailModal.clauseMay'),
    },
    prohibition: {
      icon: Ban,
      label: t('dataspace.approvals.detailModal.clauseMustNot'),
    },
    duty: {
      icon: ClipboardCheck,
      label: t('dataspace.approvals.detailModal.clauseMust'),
    },
  };

  return (
    <Modal
      isOpen={!!publication}
      onClose={onClose}
      title={publication?.dataProductName}
      subtitle={publication?.dataspaceName}
      maxWidth="640px"
      footer={
        canDecide ? (
          <>
            <Button variant="ghost-danger" onClick={onRejectClick}>
              {t('dataspace.approvals.detailModal.rejectButton')}
            </Button>
            <Button variant="primary" onClick={onApprove} loading={isApproving}>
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
          <Status
            status={STATUS_META[publication.status]}
            label={STATUS_LABEL[publication.status]}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <p className="text-[12px] font-medium text-gray-500 mb-1">
                {t('dataspace.approvals.detailModal.outputPort')}
              </p>
              <p className="text-[13px] font-mono text-gray-800 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 break-all">
                {publication.outputPort}
              </p>
            </div>
            <div>
              <p className="text-[12px] font-medium text-gray-500 mb-1">
                {t('dataspace.approvals.detailModal.visibility')}
              </p>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-primary-50 text-primary border border-primary/30">
                {publication.visibility}
              </span>
            </div>
          </div>

          <div>
            <p className="text-[12px] font-medium text-gray-500 mb-1.5">
              {t('dataspace.approvals.detailModal.description')}
            </p>
            <p className="text-[13.5px] text-gray-700 leading-relaxed">
              {publication.description}
            </p>
          </div>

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

          {canDecide && policy && (
            <NotificationBanner
              variant="warning"
              icon={AlertTriangle}
              title={t('dataspace.approvals.detailModal.approvalRequired', {
                policyName: policy.name,
              })}
              description={
                <ul className="list-disc list-inside space-y-0.5 mt-1">
                  {policy.clauses.map((clause, i) => {
                    const { label } = CLAUSE_STYLE[clause.type];
                    return (
                      <li key={i}>
                        <span className="font-medium">{label}</span>{' '}
                        {clause.text}
                      </li>
                    );
                  })}
                </ul>
              }
            />
          )}
        </div>
      )}
    </Modal>
  );
}
