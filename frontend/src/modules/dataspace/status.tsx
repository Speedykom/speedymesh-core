import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Ban } from 'lucide-react';
import { Status } from '@/common/components/ui/Status';
import type {
  ApiOutgoingRequestStatus,
  ApiTransferState,
} from './dataspace-api';
import type {
  PublicationStatus,
  TransferStatus,
  Visibility,
} from './interface';
import type { ReceivedRequestState } from './received-requests';

/**
 * The one place that says how a dataspace status looks and what it is called.
 * Every screen shows a publication, a transfer or a request of the person's
 * own through these badges, so the same status has the same colour, icon and
 * label wherever it appears.
 * The colours and icons come from the shared Status component; the words are
 * the dataspace.status.* translations.
 */

interface BadgeMeta {
  /** The key of the shared Status component (colour and icon). */
  status: string;
  labelKey: string;
  /** Replaces the icon the shared Status gives that colour, to tell two apart. */
  icon?: ReactNode;
}

export const PUBLICATION_STATUS_BADGE: Record<PublicationStatus, BadgeMeta> = {
  // Only its drafter sees it, and nobody is waiting on it yet.
  DRAFT: { status: 'draft', labelKey: 'dataspace.status.draft' },
  // Both review stages wait in the same colour, but each says which stage it
  // is in, so everyone can follow how far a publication has got.
  PENDING_TEAM_REVIEW: {
    status: 'pending',
    labelKey: 'dataspace.status.pendingTeamReview',
  },
  PENDING_APPROVAL: {
    status: 'pending',
    labelKey: 'dataspace.status.pendingOrganizationReview',
  },
  // Back in the drafter's own court, not waiting for anyone else's review.
  CHANGES_REQUESTED: {
    status: 'changes_requested',
    labelKey: 'dataspace.status.changesRequested',
  },
  APPROVED: { status: 'approved', labelKey: 'dataspace.status.live' },
  REJECTED: { status: 'rejected', labelKey: 'dataspace.status.rejected' },
  DATASPACE_REFUSED: {
    status: 'refused',
    labelKey: 'dataspace.status.refusedByDataspace',
  },
  // Rejected and revoked share a colour, so revoked keeps its own icon: a
  // publication taken back is not the same as one that was turned down.
  REVOKED: {
    status: 'revoked',
    labelKey: 'dataspace.status.revoked',
    icon: <Ban className="h-3 w-3 flex-shrink-0" />,
  },
  // The drafter took it back: ended by choice, not refused by anyone.
  WITHDRAWN: { status: 'cancelled', labelKey: 'dataspace.status.withdrawn' },
};

export const TRANSFER_STATUS_BADGE: Record<TransferStatus, BadgeMeta> = {
  REQUESTED: {
    status: 'pending',
    labelKey: 'dataspace.status.transferAwaitingReview',
  },
  AWAITING_DELIVERY: {
    status: 'approved',
    labelKey: 'dataspace.status.transferApproved',
  },
  DECLINED: { status: 'denied', labelKey: 'dataspace.status.transferDeclined' },
  ERROR: { status: 'error', labelKey: 'dataspace.status.transferError' },
};

// A request the tenant sent for an outside participant's data. Waiting on
// someone else reads amber; the agreement waiting for a manager keeps its own
// clock icon, since it is the one step that waits on the tenant itself. A
// declined or failed request reads the same as on the provider's own screens.
export const OUTGOING_REQUEST_STATUS_BADGE: Record<
  ApiOutgoingRequestStatus,
  BadgeMeta
> = {
  draft: { status: 'draft', labelKey: 'dataspace.status.requestDraft' },
  sent: { status: 'queued', labelKey: 'dataspace.status.requestSent' },
  claimed: {
    status: 'pending',
    labelKey: 'dataspace.status.requestWithConnector',
  },
  negotiating: {
    status: 'running',
    labelKey: 'dataspace.status.requestNegotiating',
  },
  agreement_pending: {
    status: 'awaiting_admin',
    labelKey: 'dataspace.status.requestAgreementPending',
  },
  accepted: {
    status: 'accepted',
    labelKey: 'dataspace.status.requestAgreementAccepted',
  },
  transferring: {
    status: 'running',
    labelKey: 'dataspace.status.requestTransferring',
  },
  received: { status: 'success', labelKey: 'dataspace.status.requestReceived' },
  declined: { status: 'denied', labelKey: 'dataspace.status.transferDeclined' },
  refused: {
    status: 'refused',
    labelKey: 'dataspace.status.requestAgreementRefused',
  },
  expired: { status: 'expired', labelKey: 'dataspace.status.requestExpired' },
  failed: { status: 'error', labelKey: 'dataspace.status.transferError' },
  cancelled: {
    status: 'cancelled',
    labelKey: 'dataspace.status.requestCancelled',
  },
};

// A request an outside participant sent us, from the engine and the review.
export const RECEIVED_REQUEST_STATUS_BADGE: Record<
  ReceivedRequestState,
  BadgeMeta
> = {
  negotiating: {
    status: 'running',
    labelKey: 'dataspace.status.requestNegotiating',
  },
  agreed: { status: 'accepted', labelKey: 'dataspace.status.receivedAgreed' },
  awaiting_review: {
    status: 'pending',
    labelKey: 'dataspace.status.receivedAwaitingReview',
  },
  approved: {
    status: 'approved',
    labelKey: 'dataspace.status.transferApproved',
  },
  declined: { status: 'denied', labelKey: 'dataspace.status.transferDeclined' },
  declined_by_policy: {
    status: 'refused',
    labelKey: 'dataspace.status.receivedDeclinedByPolicy',
  },
};

// A transfer made from one of the tenant's publications.
export const TRANSFER_STATE_BADGE: Record<ApiTransferState, BadgeMeta> = {
  REQUESTED: {
    status: 'queued',
    labelKey: 'dataspace.status.transferRequested',
  },
  PROVISIONING: {
    status: 'running',
    labelKey: 'dataspace.status.transferPreparing',
  },
  STARTED: { status: 'running', labelKey: 'dataspace.status.transferSending' },
  COMPLETED: {
    status: 'success',
    labelKey: 'dataspace.status.transferCompleted',
  },
  FAILED: { status: 'error', labelKey: 'dataspace.status.transferFailed' },
  TERMINATED: {
    status: 'cancelled',
    labelKey: 'dataspace.status.transferTerminated',
  },
};

// What a badge shows for a status it does not know, so a value the backend adds
// later leaves a neutral badge with its own name and not a broken screen.
function UnknownStatusBadge({ status }: { status: string }) {
  return <Status status="unknown" label={status} />;
}

export function PublicationStatusBadge({
  status,
  visibility,
}: {
  status: PublicationStatus;
  visibility?: Visibility;
}) {
  const { t } = useTranslation();
  const meta = PUBLICATION_STATUS_BADGE[status];
  if (!meta) return <UnknownStatusBadge status={status} />;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Status status={meta.status} label={t(meta.labelKey)} icon={meta.icon} />
      {status === 'APPROVED' && visibility === 'UNLISTED' && (
        <span className="text-[11px] italic text-muted">
          {t('dataspace.status.unlisted')}
        </span>
      )}
    </span>
  );
}

export function TransferStatusBadge({ status }: { status: TransferStatus }) {
  const { t } = useTranslation();
  const meta = TRANSFER_STATUS_BADGE[status];
  if (!meta) return <UnknownStatusBadge status={status} />;
  return <Status status={meta.status} label={t(meta.labelKey)} />;
}

export function ReceivedRequestStatusBadge({
  state,
}: {
  state: ReceivedRequestState;
}) {
  const { t } = useTranslation();
  const meta = RECEIVED_REQUEST_STATUS_BADGE[state];
  if (!meta) return <UnknownStatusBadge status={state} />;
  return <Status status={meta.status} label={t(meta.labelKey)} />;
}

export function TransferStateBadge({ state }: { state: ApiTransferState }) {
  const { t } = useTranslation();
  const meta = TRANSFER_STATE_BADGE[state];
  if (!meta) return <UnknownStatusBadge status={state} />;
  return <Status status={meta.status} label={t(meta.labelKey)} />;
}

export function OutgoingRequestStatusBadge({
  status,
}: {
  status: ApiOutgoingRequestStatus;
}) {
  const { t } = useTranslation();
  const meta = OUTGOING_REQUEST_STATUS_BADGE[status];
  if (!meta) return <UnknownStatusBadge status={status} />;
  return <Status status={meta.status} label={t(meta.labelKey)} />;
}
