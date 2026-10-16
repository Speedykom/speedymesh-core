import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Ban, Download } from 'lucide-react';
import { Status } from '@/common/components/ui/Status';
import type {
  MyRequestStatus,
  PublicationStatus,
  TransferStatus,
  Visibility,
} from './interface';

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

// A request of the person's own to consume someone else's data. A declined or
// failed one reads the same as on the provider's own screens. AWAITING_DELIVERY
// is the one exception, shown as its own teal "ready" pill below: Status has no
// teal and it is the one state meant to stand out as "ready for you".
export const MY_REQUEST_STATUS_BADGE: Record<
  Exclude<MyRequestStatus, 'AWAITING_DELIVERY'>,
  BadgeMeta
> = {
  PENDING_PROVIDER_REVIEW: {
    status: 'pending',
    labelKey: 'dataspace.status.requestProviderReviewing',
  },
  AGREEMENT_SIGNED: {
    status: 'approved',
    labelKey: 'dataspace.status.requestAgreementInPlace',
  },
  DECLINED: { status: 'denied', labelKey: 'dataspace.status.transferDeclined' },
  ERROR: { status: 'error', labelKey: 'dataspace.status.transferError' },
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

export function MyRequestStatusBadge({ status }: { status: MyRequestStatus }) {
  const { t } = useTranslation();
  if (status === 'AWAITING_DELIVERY') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium bg-primary-50 text-primary-700 border border-primary-200">
        <span className="inline-flex items-center justify-center rounded-full p-0.5 bg-primary/15">
          <Download className="h-3 w-3 flex-shrink-0" />
        </span>
        {t('dataspace.catalogueAssetDetail.readyToConsume')}
      </span>
    );
  }
  const meta = MY_REQUEST_STATUS_BADGE[status];
  if (!meta) return <UnknownStatusBadge status={status} />;
  return <Status status={meta.status} label={t(meta.labelKey)} />;
}
