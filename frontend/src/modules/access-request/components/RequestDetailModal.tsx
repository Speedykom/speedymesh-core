import { useEffect, useState } from 'react';
import { Eye, X, Check, ChevronRight, AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import { cn } from '@/common/utils';
import { Avatar } from '@/common/components/ui/Avatar';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { Status } from '@/common/components/ui/Status';
import Button from '@/common/components/ui/Button';
import Modal from '@/common/components/ui/Modal';
import { IncomingAccessRequest } from '../interface';

// Shared by /access-requests and the screens that decide a request outside it
// (the data product's Governance tab, the home dashboard), so an owner reviews
// a request, and writes the note to the requester, in the same place everywhere.

// The word typed to confirm a revoke; it is compared exactly, so it is the same in every language.
const REVOKE_CONFIRM_WORD = 'REVOKE';

// ── Status pill ────────────────────────────────────────────────
export function StatusPill({
  status,
}: {
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'REVOKED';
}) {
  const { t } = useTranslation();

  const labels: Record<typeof status, string> = {
    APPROVED: t('accessRequestList.statusPill.approved'),
    DENIED: t('accessRequestList.statusPill.declined'),
    REVOKED: t('accessRequestList.statusPill.revoked'),
    PENDING: t('accessRequestList.statusPill.pending'),
  };

  return <Status status={status.toLowerCase()} label={labels[status]} />;
}

// ── View Details button ────────────────────────────────────────
export function ViewDetailsButton({
  onClick,
  size,
  label,
  disabled,
  loading,
}: {
  onClick: () => void;
  size?: 'xs' | 'sm';
  /** Defaults to "Details". */
  label?: string;
  disabled?: boolean;
  loading?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant="ghost"
      size={size}
      icon={Eye}
      onClick={onClick}
      disabled={disabled}
      loading={loading}
      data-testid="ar-details"
    >
      {label ?? t('accessRequestList.details')}
    </Button>
  );
}

// ── Modal field ────────────────────────────────────────────────
export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
        {label}
      </p>
      {children}
    </div>
  );
}

// ── Request Detail Modal (received) ───────────────────────────
export interface RequestDetailModalProps {
  request: IncomingAccessRequest | null;
  onClose: () => void;
  onDecide: (
    id: string,
    decision: 'APPROVED' | 'DENIED',
    notes: string
  ) => Promise<void>;
  isDeciding: boolean;
  /** Without it the modal only decides; there is no Revoke access button. */
  onRevoke?: (dpId: string, requestId: string) => Promise<void>;
  isRevoking?: boolean;
  error: string | null;
  onDismissError: () => void;
}

export function RequestDetailModal({
  request,
  onClose,
  onDecide,
  isDeciding,
  onRevoke,
  isRevoking,
  error,
  onDismissError,
}: RequestDetailModalProps) {
  const { t } = useTranslation();
  const [notes, setNotes] = useState('');
  const [reasonMissing, setReasonMissing] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeConfirmText, setRevokeConfirmText] = useState('');

  // The modal stays mounted between requests; a note belongs to one request.
  useEffect(() => {
    setNotes('');
    setReasonMissing(false);
  }, [request?.id]);

  // A denial always tells the requester why; an approval's note is optional.
  const handleDeny = (id: string) => {
    if (!notes.trim()) {
      setReasonMissing(true);
      return;
    }
    onDecide(id, 'DENIED', notes.trim());
  };

  const handleClose = () => {
    setRevoking(false);
    setRevokeConfirmText('');
    onClose();
  };

  return (
    <Modal
      isOpen={!!request}
      onClose={handleClose}
      size="sm"
      tone={revoking ? 'danger' : 'default'}
      title={
        revoking
          ? t('accessRequestList.modal.revokeAccess')
          : t('accessRequestList.modal.requestDetails')
      }
      subtitle={
        revoking ? t('accessRequestList.modal.destructiveAction') : undefined
      }
      icon={
        revoking ? (
          <div className="w-8 h-8 rounded-full bg-red-100 border border-red-200 flex items-center justify-center">
            <AlertTriangle className="w-4 h-4 text-red-600" />
          </div>
        ) : undefined
      }
      headerExtra={
        request && !revoking ? (
          <StatusPill status={request.status} />
        ) : undefined
      }
    >
      {request && (
        <div className="flex flex-col gap-5">
          {/* Info grid */}
          <div className="grid grid-cols-2 gap-4">
            <Field label={t('accessRequestList.modal.requester')}>
              <div className="flex items-center gap-2.5">
                <Avatar
                  firstName={request.user.first_name}
                  lastName={request.user.last_name}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900">
                    {request.user.first_name} {request.user.last_name}
                  </p>
                  {request.user.username && (
                    <p className="text-xs text-gray-400">
                      @{request.user.username}
                    </p>
                  )}
                </div>
              </div>
            </Field>
            <Field label={t('accessRequestList.modal.team')}>
              <p className="text-sm text-gray-700">
                {request.user.team || '—'}
              </p>
            </Field>
            <Field label={t('accessRequestList.modal.dataProduct')}>
              <Link
                href={`/data-products/${request.data_product_id}`}
                className="text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1"
              >
                {request.data_product}
                <ChevronRight className="w-3 h-3" />
              </Link>
            </Field>
            <Field label={t('accessRequestList.modal.requestDate')}>
              <p className="text-sm text-gray-700">{request.created_at}</p>
            </Field>
            <Field label={t('accessRequestList.modal.accessScope')}>
              <p className="text-sm text-gray-700">
                {request.access_scope === 'TEAM'
                  ? t('accessRequestList.modal.accessScopeTeam')
                  : t('accessRequestList.modal.accessScopeIndividual')}
              </p>
            </Field>
          </div>

          {/* Reason */}
          <Field label={t('accessRequestList.modal.reason')}>
            <div className="bg-gray-50 border border-gray-100 rounded-xl px-4 py-3">
              <p className="text-sm text-gray-700 leading-relaxed">
                {request.purpose}
              </p>
            </div>
          </Field>

          {error && (
            <InlineAlert
              variant="error"
              message={error}
              onDismiss={onDismissError}
            />
          )}

          {/* Footer — pending vs resolved */}
          {request.status === 'PENDING' ? (
            <div className="flex flex-col gap-3 pt-1 border-t border-gray-100">
              <Field label={t('accessRequestList.modal.responseNotes')}>
                <Textarea
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    setReasonMissing(false);
                  }}
                  hint={t('accessRequestList.modal.responseNotesHint')}
                  error={
                    reasonMissing
                      ? t('accessRequestList.modal.denyReasonRequired')
                      : undefined
                  }
                  placeholder={t(
                    'accessRequestList.modal.responseNotesPlaceholder'
                  )}
                  rows={3}
                  textareaClassName="bg-gray-50 resize-none"
                />
              </Field>
              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  variant="outline-danger"
                  size="lg"
                  icon={X}
                  disabled={isDeciding}
                  onClick={() => handleDeny(request.id)}
                  data-testid="ar-deny"
                >
                  {t('buttons.deny')}
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  icon={Check}
                  disabled={isDeciding}
                  onClick={() => onDecide(request.id, 'APPROVED', notes.trim())}
                  data-testid="ar-approve"
                >
                  {t('buttons.approve')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 pt-1 border-t border-gray-100">
              {!revoking && (
                <>
                  {request.response_notes && (
                    <Field label={t('accessRequestList.modal.responseNotes')}>
                      <div className="bg-gray-50 border border-gray-100 rounded-xl px-4 py-3">
                        <p className="text-sm text-gray-700 leading-relaxed">
                          {request.response_notes}
                        </p>
                      </div>
                    </Field>
                  )}
                  {request.updated_at && (
                    <Field label={t('accessRequestList.modal.responseDate')}>
                      <p className="text-sm text-gray-700">
                        {request.updated_at}
                      </p>
                    </Field>
                  )}
                  {request.status === 'APPROVED' && onRevoke && (
                    <Button
                      variant="outline-danger"
                      size="lg"
                      icon={X}
                      onClick={() => setRevoking(true)}
                      className="w-full"
                    >
                      {t('accessRequestList.modal.revokeAccess')}
                    </Button>
                  )}
                  <Button
                    variant="neutral"
                    size="lg"
                    onClick={handleClose}
                    className="w-full"
                  >
                    {t('buttons.close')}
                  </Button>
                </>
              )}

              {revoking && (
                <>
                  <p className="text-sm text-gray-500 leading-relaxed">
                    {t('accessRequestList.modal.revokeConfirmPrefix')}{' '}
                    <span className="font-semibold text-gray-900">
                      {request.data_product}
                    </span>
                    .
                  </p>
                  <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                    <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-amber-800 leading-relaxed">
                      {t('accessRequestList.modal.revokeWarning')}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                      {t('accessRequestList.modal.typeConfirmType')}{' '}
                      <span className="font-mono text-red-600">
                        {REVOKE_CONFIRM_WORD}
                      </span>{' '}
                      {t('accessRequestList.modal.typeConfirmSuffix')}
                    </label>
                    <Input
                      type="text"
                      value={revokeConfirmText}
                      onChange={(e) => setRevokeConfirmText(e.target.value)}
                      placeholder={REVOKE_CONFIRM_WORD}
                      autoFocus
                      autoComplete="off"
                      inputClassName={cn(
                        'font-mono bg-gray-50 placeholder:text-gray-300',
                        revokeConfirmText === REVOKE_CONFIRM_WORD
                          ? 'border-red-400 ring-2 ring-red-100 text-red-700 focus:border-red-400 focus:ring-red-100'
                          : 'text-gray-900 focus:border-gray-400 focus:ring-gray-200'
                      )}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <Button
                      variant="neutral"
                      size="lg"
                      onClick={() => {
                        setRevoking(false);
                        setRevokeConfirmText('');
                      }}
                    >
                      {t('accessRequestList.modal.goBack')}
                    </Button>
                    <Button
                      variant="danger"
                      size="lg"
                      onClick={() =>
                        onRevoke?.(request.data_product_id, request.id)
                      }
                      disabled={
                        revokeConfirmText !== REVOKE_CONFIRM_WORD || isRevoking
                      }
                    >
                      {t('accessRequestList.modal.yesRevokeIt')}
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
