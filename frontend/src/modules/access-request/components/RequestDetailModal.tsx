import { Fragment, useEffect, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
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
import { IncomingAccessRequest } from '../interface';

// Shared by /access-requests and the screens that decide a request outside it
// (the data product's Governance tab, the home dashboard), so an owner reviews
// a request, and writes the note to the requester, in the same place everywhere.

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
    <Transition show={!!request} as={Fragment}>
      <Dialog
        as="div"
        className="fixed inset-0 z-[10000] flex items-center justify-center p-4"
        onClose={handleClose}
      >
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" />
        </Transition.Child>

        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0 scale-95 translate-y-2"
          enterTo="opacity-100 scale-100 translate-y-0"
          leave="ease-in duration-150"
          leaveFrom="opacity-100 scale-100"
          leaveTo="opacity-0 scale-95"
        >
          <div className="relative z-50 w-full max-w-md bg-white rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Coloured top strip based on status */}
            {request && (
              <div
                className={`h-1 w-full ${request.status === 'APPROVED' ? 'bg-emerald-400' : request.status === 'DENIED' ? 'bg-red-400' : request.status === 'REVOKED' ? 'bg-gray-400' : 'bg-primary'}`}
              />
            )}

            {/* Header */}
            <div
              className={`flex items-center justify-between px-6 py-4 border-b transition-colors duration-200 ${revoking ? 'bg-red-50 border-red-100' : 'border-gray-100'}`}
            >
              <div className="flex items-center gap-3">
                {revoking && (
                  <div className="w-8 h-8 rounded-full bg-red-100 border border-red-200 flex items-center justify-center">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                  </div>
                )}
                {!revoking && request && (
                  <Avatar
                    firstName={request.user.first_name}
                    lastName={request.user.last_name}
                    size="md"
                  />
                )}
                <div>
                  <h2 className="text-sm font-bold text-gray-900">
                    {revoking
                      ? t('accessRequestList.modal.revokeAccess')
                      : t('accessRequestList.modal.requestDetails')}
                  </h2>
                  {revoking && (
                    <p className="text-[10px] font-bold text-red-600 uppercase tracking-widest mt-0.5">
                      {t('accessRequestList.modal.destructiveAction')}
                    </p>
                  )}
                  {!revoking && request && (
                    <p className="text-xs text-gray-400">
                      {request.user.first_name} {request.user.last_name}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {request && !revoking && <StatusPill status={request.status} />}
                <Button
                  variant="ghost"
                  size="sm"
                  icon={X}
                  aria-label={t('buttons.close')}
                  onClick={handleClose}
                />
              </div>
            </div>

            {request && (
              <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
                {/* Info grid */}
                <div className="grid grid-cols-2 gap-4">
                  <Field label={t('accessRequestList.modal.requester')}>
                    <p className="text-sm font-semibold text-gray-900">
                      {request.user.first_name} {request.user.last_name}
                    </p>
                    {request.user.username && (
                      <p className="text-xs text-gray-400">
                        @{request.user.username}
                      </p>
                    )}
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
                    <p className="text-sm text-gray-700">
                      {request.created_at}
                    </p>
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
                        onClick={() =>
                          onDecide(request.id, 'APPROVED', notes.trim())
                        }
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
                          <Field
                            label={t('accessRequestList.modal.responseNotes')}
                          >
                            <div className="bg-gray-50 border border-gray-100 rounded-xl px-4 py-3">
                              <p className="text-sm text-gray-700 leading-relaxed">
                                {request.response_notes}
                              </p>
                            </div>
                          </Field>
                        )}
                        {request.updated_at && (
                          <Field
                            label={t('accessRequestList.modal.responseDate')}
                          >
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
                              REVOKE
                            </span>{' '}
                            {t('accessRequestList.modal.typeConfirmSuffix')}
                          </label>
                          <Input
                            type="text"
                            value={revokeConfirmText}
                            onChange={(e) =>
                              setRevokeConfirmText(e.target.value)
                            }
                            placeholder="REVOKE"
                            autoFocus
                            autoComplete="off"
                            inputClassName={cn(
                              'font-mono bg-gray-50 placeholder:text-gray-300',
                              revokeConfirmText === 'REVOKE'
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
                              revokeConfirmText !== 'REVOKE' || isRevoking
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
          </div>
        </Transition.Child>
      </Dialog>
    </Transition>
  );
}
