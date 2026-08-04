import { Fragment, useState, useEffect } from 'react';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { Dialog, Transition } from '@headlessui/react';
import {
  Eye,
  X,
  Check,
  Inbox,
  Send,
  Clock,
  ChevronRight,
  AlertTriangle,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { motion, AnimatePresence } from 'framer-motion';
import PageHeading from '@/common/components/ui/PageHeading';
import { AccessRequest, IncomingAccessRequest } from '../interface';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import {
  useGetMyAccessRequestsQuery,
  useGetIncomingAccessRequestsQuery,
  useCancelAccessRequestMutation,
  useDecideAccessRequestMutation,
  useRevokeAccessRequestMutation,
} from '../access-request';

function Avatar({ name, size = 'sm' }: { name: string; size?: 'sm' | 'md' }) {
  const colors = [
    'bg-violet-100 text-violet-700',
    'bg-sky-100 text-sky-700',
    'bg-amber-100 text-amber-700',
    'bg-rose-100 text-rose-700',
    'bg-teal-100 text-teal-700',
  ];
  const color = colors[name.charCodeAt(0) % colors.length];
  const sz = size === 'md' ? 'w-10 h-10 text-sm' : 'w-8 h-8 text-xs';
  return (
    <div
      className={`${sz} ${color} rounded-full flex items-center justify-center font-semibold flex-shrink-0`}
    >
      {name.slice(0, 2).toUpperCase()}
    </div>
  );
}

// ── Status pill ────────────────────────────────────────────────
function StatusPill({ status }: { status: string }) {
  const { t } = useTranslation();

  if (status === 'APPROVED') {
    return (
      <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
        <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 12 12" fill="none">
          <circle cx="6" cy="6" r="6" fill="#d1fae5" />
          <path
            d="M3.5 6l1.8 1.8L8.5 4.5"
            stroke="#059669"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {t('accessRequestList.statusPill.approved')}
      </span>
    );
  }
  if (status === 'DENIED') {
    return (
      <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-red-50 text-red-700 border border-red-200">
        <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 12 12" fill="none">
          <circle cx="6" cy="6" r="6" fill="#fee2e2" />
          <path
            d="M4 4l4 4M8 4l-4 4"
            stroke="#dc2626"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
        {t('accessRequestList.statusPill.declined')}
      </span>
    );
  }
  if (status === 'REVOKED') {
    return (
      <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-gray-100 text-gray-500 border border-gray-200">
        <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 12 12" fill="none">
          <circle cx="6" cy="6" r="6" fill="#e5e7eb" />
          <path
            d="M3.5 6h5"
            stroke="#9ca3af"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
        {t('accessRequestList.statusPill.revoked')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-[6px] px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
      <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 12 12" fill="none">
        <circle cx="6" cy="6" r="6" fill="#fef3c7" />
        <path
          d="M6 3.5v3l1.5 1.5"
          stroke="#d97706"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {t('accessRequestList.statusPill.pending')}
    </span>
  );
}

// ── Stat card ──────────────────────────────────────────────────
function StatCard({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string;
  value: number;
  icon: React.ElementType;
  accent: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm px-5 py-4 flex items-center gap-4">
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center ${accent}`}
      >
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900 leading-none">{value}</p>
        <p className="text-xs text-gray-500 mt-0.5">{label}</p>
      </div>
    </div>
  );
}

// ── Table primitives ───────────────────────────────────────────
function TableWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white border border-[#e5e7eb] rounded-[14px]">
      <div className="overflow-x-auto rounded-b-[14px]">
        <table className="w-full">{children}</table>
      </div>
    </div>
  );
}

function Th({ children }: { children?: React.ReactNode }) {
  return (
    <th className="bg-[#f9fafb] text-left px-6 py-4 text-[14px] font-medium text-[#6b7280] border-b border-[#e5e7eb] whitespace-nowrap">
      {children}
    </th>
  );
}

function Td({
  children,
  muted,
}: {
  children: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <td
      className={`px-6 py-4 text-[15px] ${muted ? 'text-[#6b7280]' : 'text-[#111827]'}`}
    >
      {children}
    </td>
  );
}

// ── View Details button ────────────────────────────────────────
function ViewDetailsButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      onClick={onClick}
      data-testid="ar-details"
      className="flex items-center gap-[6px] text-[14px] text-[#6a7282] hover:text-[#374151] transition-colors"
    >
      <Eye size={15} />
      {t('accessRequestList.details')}
    </button>
  );
}

// ── Modal field ────────────────────────────────────────────────
function Field({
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
interface ModalProps {
  request: IncomingAccessRequest | null;
  onClose: () => void;
  onDecide: (
    id: string,
    decision: 'APPROVED' | 'DENIED',
    notes: string
  ) => Promise<void>;
  isDeciding: boolean;
  onRevoke: (dpId: string, requestId: string) => Promise<void>;
  isRevoking: boolean;
}

function RequestDetailModal({
  request,
  onClose,
  onDecide,
  isDeciding,
  onRevoke,
  isRevoking,
}: ModalProps) {
  const { t } = useTranslation();
  const [notes, setNotes] = useState('');
  const [revoking, setRevoking] = useState(false);
  const [revokeConfirmText, setRevokeConfirmText] = useState('');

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
                    name={`${request.user.first_name}${request.user.last_name}`}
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
                <button
                  onClick={handleClose}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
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
                      className="text-sm font-semibold text-[#56a09a] hover:underline inline-flex items-center gap-1"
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

                {/* Footer — pending vs resolved */}
                {request.status === 'PENDING' ? (
                  <div className="flex flex-col gap-3 pt-1 border-t border-gray-100">
                    <Field
                      label={t('accessRequestList.modal.responseNotesOptional')}
                    >
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="e.g. 'Read-only access only'…"
                        rows={3}
                        className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm text-gray-900 bg-gray-50 placeholder:text-gray-400 resize-none focus:outline-none focus:ring-2 focus:ring-[#56a09a]/30 focus:border-[#56a09a] transition-all"
                      />
                    </Field>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        disabled={isDeciding}
                        onClick={() => onDecide(request.id, 'DENIED', notes)}
                        data-testid="ar-deny"
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-50 text-red-700 text-sm font-semibold border border-red-200 hover:bg-red-100 disabled:opacity-50 transition-colors"
                      >
                        <X className="w-4 h-4" />{' '}
                        {t('accessRequestList.modal.decline')}
                      </button>
                      <button
                        disabled={isDeciding}
                        onClick={() => onDecide(request.id, 'APPROVED', notes)}
                        data-testid="ar-approve"
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#56a09a] text-white text-sm font-semibold hover:bg-[#4a8f89] disabled:opacity-50 transition-colors"
                      >
                        <Check className="w-4 h-4" />{' '}
                        {t('accessRequestList.modal.approve')}
                      </button>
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
                        {request.status === 'APPROVED' && (
                          <button
                            onClick={() => setRevoking(true)}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm font-semibold hover:bg-red-100 transition-colors"
                          >
                            <X className="w-4 h-4" />
                            {t('accessRequestList.modal.revokeAccess')}
                          </button>
                        )}
                        <button
                          onClick={handleClose}
                          className="w-full py-2.5 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-700 transition-colors"
                        >
                          {t('accessRequestList.modal.close')}
                        </button>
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
                          <input
                            type="text"
                            value={revokeConfirmText}
                            onChange={(e) =>
                              setRevokeConfirmText(e.target.value)
                            }
                            placeholder="REVOKE"
                            autoFocus
                            autoComplete="off"
                            className={`w-full border rounded-xl px-3.5 py-2.5 text-sm font-mono bg-gray-50 placeholder:text-gray-300 focus:outline-none transition-all ${
                              revokeConfirmText === 'REVOKE'
                                ? 'border-red-400 ring-2 ring-red-100 text-red-700'
                                : 'border-gray-200 text-gray-900 focus:border-gray-400'
                            }`}
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                          <button
                            onClick={() => {
                              setRevoking(false);
                              setRevokeConfirmText('');
                            }}
                            className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-700 text-sm font-semibold hover:bg-gray-50 transition-colors"
                          >
                            {t('accessRequestList.modal.goBack')}
                          </button>
                          <button
                            onClick={() =>
                              onRevoke(request.data_product_id, request.id)
                            }
                            disabled={
                              revokeConfirmText !== 'REVOKE' || isRevoking
                            }
                            className="px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed enabled:hover:bg-red-700"
                          >
                            {t('accessRequestList.modal.yesRevokeIt')}
                          </button>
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

// ── Sent Request Detail Modal ──────────────────────────────────
interface SentModalProps {
  request: AccessRequest | null;
  onClose: () => void;
  onCancel: (id: string) => void;
}

function SentRequestDetailModal({
  request,
  onClose,
  onCancel,
}: SentModalProps) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const handleClose = () => {
    setConfirming(false);
    setConfirmText('');
    onClose();
  };

  const handleConfirmCancel = () => {
    if (!request) return;
    onCancel(request.id);
    setConfirming(false);
    setConfirmText('');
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
            {request && (
              <div
                className={`h-1 w-full ${request.status === 'APPROVED' ? 'bg-emerald-400' : request.status === 'DENIED' ? 'bg-red-400' : 'bg-primary'}`}
              />
            )}

            {/* Header */}
            <div
              className={`flex items-center justify-between px-6 py-4 border-b transition-colors duration-200 ${confirming ? 'bg-red-50 border-red-100' : 'border-gray-100'}`}
            >
              <div className="flex items-center gap-3">
                {confirming && (
                  <div className="w-8 h-8 rounded-full bg-red-100 border border-red-200 flex items-center justify-center">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                  </div>
                )}
                <div>
                  <h2 className="text-sm font-bold text-gray-900">
                    {confirming
                      ? t('accessRequestList.modal.cancelRequest')
                      : t('accessRequestList.modal.requestDetails')}
                  </h2>
                  {confirming && (
                    <p className="text-[10px] font-bold text-red-600 uppercase tracking-widest mt-0.5">
                      {t('accessRequestList.modal.destructiveAction')}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {request && !confirming && (
                  <StatusPill status={request.status} />
                )}
                <button
                  onClick={handleClose}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {request && (
              <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
                {!confirming && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <Field label={t('accessRequestList.modal.dataProduct')}>
                        <Link
                          href={`/data-products/${request.resource.id}`}
                          className="text-sm font-semibold text-[#56a09a] hover:underline inline-flex items-center gap-1"
                        >
                          {request.resource.name}
                          <ChevronRight className="w-3 h-3" />
                        </Link>
                      </Field>
                      <Field label={t('accessRequestList.modal.owner')}>
                        <p className="text-sm text-gray-700">
                          {request.owner_name || '—'}
                        </p>
                      </Field>
                      <Field label={t('accessRequestList.modal.requestDate')}>
                        <p className="text-sm text-gray-700">
                          {request.created_at}
                        </p>
                      </Field>
                    </div>

                    <Field label={t('accessRequestList.modal.reason')}>
                      <div className="bg-gray-50 border border-gray-100 rounded-xl px-4 py-3">
                        <p className="text-sm text-gray-700 leading-relaxed">
                          {request.purpose}
                        </p>
                      </div>
                    </Field>

                    <div className="flex flex-col gap-2.5 pt-1 border-t border-gray-100">
                      {request.status !== 'PENDING' &&
                        request.response_notes && (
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
                      {request.status !== 'PENDING' && request.updated_at && (
                        <Field
                          label={t('accessRequestList.modal.responseDate')}
                        >
                          <p className="text-sm text-gray-700">
                            {request.updated_at}
                          </p>
                        </Field>
                      )}
                      {request.status === 'PENDING' && request.can_cancel && (
                        <button
                          onClick={() => setConfirming(true)}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm font-semibold hover:bg-red-100 transition-colors"
                        >
                          <X className="w-4 h-4" />{' '}
                          {t('accessRequestList.modal.cancelRequest')}
                        </button>
                      )}
                      <button
                        onClick={handleClose}
                        className="w-full py-2.5 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-700 transition-colors"
                      >
                        {t('accessRequestList.modal.close')}
                      </button>
                    </div>
                  </>
                )}

                {confirming && (
                  <>
                    <p className="text-sm text-gray-500 leading-relaxed">
                      {t('accessRequestList.modal.cancelConfirmPrefix')}{' '}
                      <span className="font-semibold text-gray-900">
                        {request.resource.name}
                      </span>
                      .
                    </p>

                    <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                      <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                      <p className="text-xs text-amber-800 leading-relaxed">
                        {t('accessRequestList.modal.cancelWarning')}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                        {t('accessRequestList.modal.typeConfirmType')}{' '}
                        <span className="font-mono text-red-600">CANCEL</span>{' '}
                        {t('accessRequestList.modal.typeConfirmSuffix')}
                      </label>
                      <input
                        type="text"
                        value={confirmText}
                        onChange={(e) => setConfirmText(e.target.value)}
                        placeholder="CANCEL"
                        autoFocus
                        autoComplete="off"
                        className={`w-full border rounded-xl px-3.5 py-2.5 text-sm font-mono bg-gray-50 placeholder:text-gray-300 focus:outline-none transition-all ${
                          confirmText === 'CANCEL'
                            ? 'border-red-400 ring-2 ring-red-100 text-red-700'
                            : 'border-gray-200 text-gray-900 focus:border-gray-400'
                        }`}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <button
                        onClick={() => {
                          setConfirming(false);
                          setConfirmText('');
                        }}
                        className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-700 text-sm font-semibold hover:bg-gray-50 transition-colors"
                      >
                        {t('accessRequestList.modal.goBack')}
                      </button>
                      <button
                        onClick={handleConfirmCancel}
                        disabled={confirmText !== 'CANCEL'}
                        className="px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed enabled:hover:bg-red-700"
                      >
                        {t('accessRequestList.modal.yesCancelIt')}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </Transition.Child>
      </Dialog>
    </Transition>
  );
}

// ── Main component ─────────────────────────────────────────────
export default function AccessRequestList() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'received' | 'sent'>('received');
  const [statusFilter, setStatusFilter] = useState('all');
  const [localSearch, setLocalSearch] = useState('');
  const [selectedRequest, setSelectedRequest] =
    useState<IncomingAccessRequest | null>(null);
  const [selectedSentRequest, setSelectedSentRequest] =
    useState<AccessRequest | null>(null);
  const [successAction, setSuccessAction] = useState<
    'approved' | 'denied' | 'revoked' | null
  >(null);

  const {
    data: incomingData,
    isLoading: incomingLoading,
    refetch: refetchIncoming,
  } = useGetIncomingAccessRequestsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });

  const incomingRequests: IncomingAccessRequest[] =
    incomingData?.access_requests || [];
  const pendingCount = incomingRequests.filter(
    (r) => r.status === 'PENDING'
  ).length;

  useEffect(() => {
    setStatusFilter('all');
    setLocalSearch('');
  }, [activeTab]);

  const [decideRequest, { isLoading: isDeciding }] =
    useDecideAccessRequestMutation();

  const handleDecide = async (
    id: string,
    decision: 'APPROVED' | 'DENIED',
    notes: string
  ) => {
    try {
      await decideRequest({
        request_id: id,
        request_decision: decision,
        response_notes: notes,
      }).unwrap();
      await refetchIncoming();
      setSelectedRequest(null);
      setSuccessAction(decision === 'APPROVED' ? 'approved' : 'denied');
    } catch {
      toast.error(t('dataProductsGovernance.updateError'));
    }
  };

  const {
    data: myData,
    isLoading: myLoading,
    refetch: refetchMy,
  } = useGetMyAccessRequestsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });

  const myRequests: AccessRequest[] = myData?.requests || [];
  const myPendingCount = myRequests.filter(
    (r) => r.status === 'PENDING'
  ).length;

  const q = localSearch.toLowerCase();
  const filteredIncoming = incomingRequests
    .filter((r) => statusFilter === 'all' || r.status === statusFilter)
    .filter(
      (r) =>
        !q ||
        `${r.user.first_name} ${r.user.last_name}`.toLowerCase().includes(q) ||
        r.data_product.toLowerCase().includes(q) ||
        (r.user.username || '').toLowerCase().includes(q)
    );
  const filteredMy = myRequests
    .filter((r) => statusFilter === 'all' || r.status === statusFilter)
    .filter(
      (r) =>
        !q ||
        r.resource.name.toLowerCase().includes(q) ||
        (r.owner_name || '').toLowerCase().includes(q)
    );

  const activeRequests: { status: string }[] =
    activeTab === 'received' ? incomingRequests : myRequests;
  const statusCounts = {
    all: activeRequests.length,
    PENDING: activeRequests.filter((r) => r.status === 'PENDING').length,
    APPROVED: activeRequests.filter((r) => r.status === 'APPROVED').length,
    DENIED: activeRequests.filter((r) => r.status === 'DENIED').length,
  };
  const filterActiveCount = statusFilter !== 'all' ? 1 : 0;

  const [revokeAccess, { isLoading: isRevoking }] =
    useRevokeAccessRequestMutation();

  const handleRevoke = async (dpId: string, requestId: string) => {
    try {
      await revokeAccess({ dp_id: dpId, request_id: requestId }).unwrap();
      await refetchIncoming();
      setSelectedRequest(null);
      setSuccessAction('revoked');
    } catch {
      toast.error(t('dataProductsGovernance.updateError'));
    }
  };

  const [cancelRequest] = useCancelAccessRequestMutation();

  const handleCancelRequest = async (id: string) => {
    try {
      await cancelRequest(id).unwrap();
      await refetchMy();
    } catch {
      // already gone or not cancellable
    }
  };

  return (
    <div className="min-h-full space-y-6">
      {/* Page heading */}
      <PageHeading
        title={t('accessRequestList.title')}
        subtitle={t('accessRequestList.subtitle')}
        className="mb-0"
      />

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard
          label={t('accessRequestList.statCards.received')}
          value={incomingRequests.length}
          icon={Inbox}
          accent="bg-primary/10 text-primary"
        />
        <StatCard
          label={t('accessRequestList.statCards.pendingReview')}
          value={pendingCount}
          icon={Clock}
          accent="bg-amber-50 text-amber-600"
        />
        <StatCard
          label={t('accessRequestList.statCards.sent')}
          value={myRequests.length}
          icon={Send}
          accent="bg-primary/10 text-primary"
        />
        <StatCard
          label={t('accessRequestList.statCards.awaitingResponse')}
          value={myPendingCount}
          icon={Clock}
          accent="bg-amber-50 text-amber-600"
        />
      </div>

      {/* Search + Filter row */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9ca3af] pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={
              activeTab === 'received'
                ? t('accessRequestList.searchPlaceholder.received') ||
                  'Search by requester or data product…'
                : t('accessRequestList.searchPlaceholder.sent') ||
                  'Search by data product or owner…'
            }
            className="w-full h-[41px] pl-10 pr-4 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#56a09a]/20 focus:border-[#56a09a] transition-colors"
          />
        </div>
        <FilterPanel
          activeCount={filterActiveCount}
          onClear={() => setStatusFilter('all')}
          label={t('adminsManagement.filtersBtn')}
          clearLabel={t('adminsManagement.filterClear')}
          sections={[
            {
              type: 'radio-list',
              label: t('adminsManagement.filterStatus'),
              value: statusFilter,
              onChange: setStatusFilter,
              options: [
                {
                  value: 'all',
                  label: t('adminsManagement.filter_all'),
                  count: statusCounts.all,
                  dot: null,
                },
                {
                  value: 'PENDING',
                  label: t('accessRequestList.statusPill.pending'),
                  count: statusCounts.PENDING,
                  dot: '#d97706',
                },
                {
                  value: 'APPROVED',
                  label: t('accessRequestList.statusPill.approved'),
                  count: statusCounts.APPROVED,
                  dot: '#059669',
                },
                {
                  value: 'DENIED',
                  label: t('accessRequestList.statusPill.declined'),
                  count: statusCounts.DENIED,
                  dot: '#dc2626',
                },
              ],
            },
          ]}
        />
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200">
        {(['received', 'sent'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex items-center gap-2 px-5 py-3 text-sm font-medium transition-colors duration-150 border-b-2 -mb-px ${
              activeTab === tab
                ? 'border-primary text-primary'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab === 'received' ? (
              <Inbox className="w-4 h-4" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            {tab === 'received'
              ? t('accessRequestList.tabs.received')
              : t('accessRequestList.tabs.sent')}
            <span
              className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                activeTab === tab
                  ? 'bg-primary/10 text-primary'
                  : 'bg-gray-100 text-gray-400'
              }`}
            >
              {tab === 'received' ? incomingRequests.length : myRequests.length}
            </span>
          </button>
        ))}
      </div>

      {/* Tab content */}
      <AnimatePresence mode="wait">
        {activeTab === 'received' && (
          <motion.div
            key="received"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
          >
            {incomingLoading ? (
              <div className="flex items-center justify-center py-20">
                <div className="w-6 h-6 border-2 border-[#56a09a] border-t-transparent rounded-full animate-spin" />
              </div>
            ) : filteredIncoming.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title={t('accessRequestList.emptyState.noReceivedRequests')}
                description={t(
                  'accessRequestList.emptyState.receivedDescription'
                )}
              />
            ) : (
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>{t('accessRequestList.table.requester')}</Th>
                    <Th>{t('accessRequestList.table.dataProduct')}</Th>
                    <Th>{t('accessRequestList.table.date')}</Th>
                    <Th>{t('accessRequestList.table.status')}</Th>
                    <Th></Th>
                  </tr>
                </thead>
                <tbody>
                  {filteredIncoming.map((req, k) => (
                    <motion.tr
                      key={req.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: k * 0.04 }}
                      className="border-b border-[#e5e7eb] last:border-b-0 hover:bg-[#f9fafb] transition-colors group"
                      style={{ height: '76px' }}
                    >
                      <Td>
                        <div className="flex items-center gap-3">
                          <Avatar
                            name={`${req.user.first_name}${req.user.last_name}`}
                          />
                          <div>
                            <p className="text-[14px] font-semibold text-[#111827]">
                              {req.user.first_name} {req.user.last_name}
                            </p>
                            {req.user.username && (
                              <p className="text-[13px] text-[#6b7280]">
                                @{req.user.username}
                              </p>
                            )}
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <Link
                          href={`/data-products/${req.data_product_id}`}
                          className="text-[15px] font-medium text-[#56a09a] hover:underline inline-flex items-center gap-1"
                        >
                          {req.data_product}
                          <ChevronRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </Link>
                      </Td>
                      <Td muted>{req.created_at}</Td>
                      <Td>
                        <StatusPill status={req.status} />
                      </Td>
                      <td className="px-6 py-4">
                        <ViewDetailsButton
                          onClick={() => setSelectedRequest(req)}
                        />
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </TableWrapper>
            )}
          </motion.div>
        )}

        {activeTab === 'sent' && (
          <motion.div
            key="sent"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
          >
            {myLoading ? (
              <div className="flex items-center justify-center py-20">
                <div className="w-6 h-6 border-2 border-[#56a09a] border-t-transparent rounded-full animate-spin" />
              </div>
            ) : filteredMy.length === 0 ? (
              <EmptyState
                icon={Send}
                title={t('accessRequestList.emptyState.noSentRequests')}
                description={t('accessRequestList.emptyState.sentDescription')}
              />
            ) : (
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>{t('accessRequestList.table.dataProduct')}</Th>
                    <Th>{t('accessRequestList.table.owner')}</Th>
                    <Th>{t('accessRequestList.table.date')}</Th>
                    <Th>{t('accessRequestList.table.status')}</Th>
                    <Th></Th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMy.map((req, k) => (
                    <motion.tr
                      key={req.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: k * 0.04 }}
                      className="border-b border-[#e5e7eb] last:border-b-0 hover:bg-[#f9fafb] transition-colors group"
                      style={{ height: '76px' }}
                    >
                      <Td>
                        <Link
                          href={`/data-products/${req.resource.id}`}
                          className="text-[15px] font-semibold text-[#56a09a] hover:underline inline-flex items-center gap-1"
                        >
                          {req.resource.name}
                          <ChevronRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </Link>
                      </Td>
                      <Td>{req.owner_name || '—'}</Td>
                      <Td muted>{req.created_at}</Td>
                      <Td>
                        <StatusPill status={req.status} />
                      </Td>
                      <td className="px-6 py-4">
                        <ViewDetailsButton
                          onClick={() => setSelectedSentRequest(req)}
                        />
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </TableWrapper>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <RequestDetailModal
        request={selectedRequest}
        onClose={() => setSelectedRequest(null)}
        onDecide={handleDecide}
        isDeciding={isDeciding}
        onRevoke={handleRevoke}
        isRevoking={isRevoking}
      />
      <SentRequestDetailModal
        request={selectedSentRequest}
        onClose={() => setSelectedSentRequest(null)}
        onCancel={handleCancelRequest}
      />

      {successAction && (
        <ConfirmationModal
          variant={successAction === 'approved' ? 'success' : 'warning'}
          solidIcon
          title={t(`accessRequestList.actionSuccess.${successAction}`)}
          message={t(`dataProductsGovernance.${successAction}Success`)}
          confirmLabel={t('accessRequestList.actionSuccess.close')}
          onClose={() => setSuccessAction(null)}
        />
      )}
    </div>
  );
}
