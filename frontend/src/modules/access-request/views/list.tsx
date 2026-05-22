import { Fragment, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { Eye, X, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { motion, AnimatePresence } from 'framer-motion';
import { AccessRequest, IncomingAccessRequest } from '../interface';
import {
  useGetMyAccessRequestsQuery,
  useGetIncomingAccessRequestsQuery,
  useCancelAccessRequestMutation,
  useDecideAccessRequestMutation,
} from '../access-request';

// ── Status pill ────────────────────────────────────────────────
function StatusPill({ status }: { status: string }) {
  if (status === 'APPROVED') {
    return (
      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#dcfce7] text-[#56a09a]">
        Approved
      </span>
    );
  }
  if (status === 'DENIED') {
    return (
      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#ffe2e2] text-[#9f0712]">
        Declined
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#fef9c2] text-[#894b00]">
      Pending
    </span>
  );
}

// ── View Details button ────────────────────────────────────────
function ViewDetailsButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-[#56a09a] text-white text-xs font-medium hover:bg-[#4a8f89] transition-colors"
    >
      <Eye className="w-4 h-4" />
      View Details
    </button>
  );
}

// ── Table shell ────────────────────────────────────────────────
function TableWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div className="border border-[#ebe6e8] rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">{children}</table>
      </div>
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="bg-[#f1edee] px-6 py-4 text-left text-sm font-semibold text-[#0b0b0b] border-b border-[#ebe6e8] whitespace-nowrap">
      {children}
    </th>
  );
}

function Td({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <td className={`px-6 py-5 text-sm ${muted ? 'text-[#717171]' : 'text-[#0b0b0b]'} border-b border-[#ebe6e8]`}>
      {children}
    </td>
  );
}

// ── Request Detail Modal ───────────────────────────────────────
interface ModalProps {
  request: IncomingAccessRequest | null;
  onClose: () => void;
  onDecide: (id: string, decision: 'APPROVED' | 'DENIED', notes: string) => Promise<void>;
  isDeciding: boolean;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">{label}</p>
      {children}
    </div>
  );
}

function RequestDetailModal({ request, onClose, onDecide, isDeciding }: ModalProps) {
  const [notes, setNotes] = useState('');

  return (
    <Transition show={!!request} as={Fragment}>
      <Dialog as="div" className="fixed inset-0 z-40 flex items-center justify-center" onClose={onClose}>
        {/* Backdrop */}
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/50" />
        </Transition.Child>

        {/* Modal */}
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0 scale-95"
          enterTo="opacity-100 scale-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100 scale-100"
          leaveTo="opacity-0 scale-95"
        >
          <div className="relative z-50 w-full max-w-[448px] mx-4 bg-white border border-[#ebe6e8] rounded-lg shadow-xl max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#ebe6e8]">
              <h2 className="text-lg font-semibold text-[#0b0b0b]">Request Details</h2>
              <button
                onClick={onClose}
                className="p-1 rounded text-[#717171] hover:text-[#0b0b0b] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {request && (
              <div className="flex-1 overflow-y-auto px-6 pt-4 pb-6 flex flex-col gap-4">
                {/* Status row */}
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[#717171]">Status</span>
                  <StatusPill status={request.status} />
                </div>

                {/* Fields section */}
                <div className="flex flex-col gap-3 border-t border-[#ebe6e8] pt-4">
                  <Field label="Requester">
                    <p className="text-sm font-medium text-[#0b0b0b]">
                      {request.user.first_name} {request.user.last_name}
                    </p>
                    {request.user.username && (
                      <p className="text-xs text-[#717171]">{request.user.username}</p>
                    )}
                  </Field>

                  <Field label="Data Product">
                    <p className="text-sm font-medium text-[#0b0b0b]">{request.data_product}</p>
                  </Field>

                  <Field label="Request Date">
                    <p className="text-sm text-[#0b0b0b]">{request.created_at}</p>
                  </Field>

                  <Field label="Intended Use Case">
                    <p className="text-sm text-[#0b0b0b]">
                      {request.access_scope === 'TEAM' ? 'Team Access' : 'Individual Access'}
                    </p>
                  </Field>

                  <Field label="Project / Team">
                    <p className="text-sm text-[#0b0b0b]">{request.user.team || '—'}</p>
                  </Field>

                  <Field label="Reason">
                    <div className="bg-[#f1edee] rounded-lg px-3 py-3">
                      <p className="text-sm text-[#0b0b0b] leading-relaxed">{request.purpose}</p>
                    </div>
                  </Field>
                </div>

                {/* Footer section — differs by status */}
                {request.status === 'PENDING' ? (
                  <div className="flex flex-col gap-3 border-t border-[#ebe6e8] pt-4">
                    <Field label="Add Response Notes (Optional)">
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Add any notes or conditions (e.g., 'Read-only access only')..."
                        rows={3}
                        className="w-full border border-[#ebe6e8] rounded-lg px-3 py-2 text-sm text-[#0b0b0b] bg-[#fcfbfc] placeholder:text-[#717171] resize-none focus:outline-none focus:ring-1 focus:ring-[#56a09a]"
                      />
                    </Field>

                    <div className="flex gap-2">
                      <button
                        disabled={isDeciding}
                        onClick={() => onDecide(request.id, 'DENIED', notes)}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#ef4444] text-white text-base font-medium hover:bg-[#dc2626] disabled:opacity-50 transition-colors"
                      >
                        <X className="w-4 h-4" />
                        Decline
                      </button>
                      <button
                        disabled={isDeciding}
                        onClick={() => onDecide(request.id, 'APPROVED', notes)}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#56a09a] text-white text-base font-medium hover:bg-[#4a8f89] disabled:opacity-50 transition-colors"
                      >
                        <Check className="w-4 h-4" />
                        Approve
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 border-t border-[#ebe6e8] pt-4">
                    {request.response_notes && (
                      <Field label="Response Notes">
                        <div className="bg-[#f1edee] rounded-lg px-3 py-3">
                          <p className="text-sm text-[#0b0b0b] leading-relaxed">{request.response_notes}</p>
                        </div>
                      </Field>
                    )}

                    {request.updated_at && (
                      <Field label="Response Date">
                        <p className="text-sm text-[#0b0b0b]">{request.updated_at}</p>
                      </Field>
                    )}

                    <button
                      onClick={onClose}
                      className="w-full px-4 py-2.5 rounded-lg bg-[#56a09a] text-white text-base font-medium hover:bg-[#4a8f89] transition-colors mt-1"
                    >
                      Close
                    </button>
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

function SentRequestDetailModal({ request, onClose, onCancel }: SentModalProps) {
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
      <Dialog as="div" className="fixed inset-0 z-40 flex items-center justify-center" onClose={handleClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100"
          leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/50" />
        </Transition.Child>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100"
          leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95"
        >
          <div className="relative z-50 w-full max-w-[448px] mx-4 bg-white border border-[#ebe6e8] rounded-lg shadow-xl max-h-[90vh] flex flex-col overflow-hidden">

            {/* Header — changes colour in confirmation step */}
            <div className={`flex items-center justify-between px-6 py-4 border-b transition-colors duration-200 ${confirming ? 'bg-[#fff5f5] border-[#fecdd3]' : 'border-[#ebe6e8]'}`}>
              <div className="flex items-center gap-3">
                {confirming && (
                  <div className="w-7 h-7 rounded-full bg-[#ffe2e2] border border-[#fca5a5] flex items-center justify-center">
                    <X className="w-3.5 h-3.5 text-[#9f0712]" strokeWidth={2.5} />
                  </div>
                )}
                <div>
                  <h2 className="text-[15px] font-semibold text-[#0b0b0b] leading-snug">
                    {confirming ? 'Cancel Request' : 'Request Details'}
                  </h2>
                  {confirming && (
                    <p className="text-[10px] font-semibold text-[#9f0712] uppercase tracking-wide mt-0.5">
                      Destructive action
                    </p>
                  )}
                </div>
              </div>
              <button onClick={handleClose} className="p-1 rounded text-[#717171] hover:text-[#0b0b0b] transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {request && (
              <div className="flex-1 overflow-y-auto px-6 pt-4 pb-6 flex flex-col gap-4">
                {/* ── Details view ── */}
                {!confirming && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-[#717171]">Status</span>
                      <StatusPill status={request.status} />
                    </div>

                    <div className="flex flex-col gap-3 border-t border-[#ebe6e8] pt-4">
                      <Field label="Data Product">
                        <p className="text-sm font-medium text-[#0b0b0b]">{request.resource.name}</p>
                      </Field>
                      <Field label="Owner">
                        <p className="text-sm text-[#0b0b0b]">{request.owner_name || '—'}</p>
                      </Field>
                      <Field label="Request Date">
                        <p className="text-sm text-[#0b0b0b]">{request.created_at}</p>
                      </Field>
                      <Field label="Reason">
                        <div className="bg-[#f1edee] rounded-lg px-3 py-3">
                          <p className="text-sm text-[#0b0b0b] leading-relaxed">{request.purpose}</p>
                        </div>
                      </Field>
                    </div>

                    <div className="flex flex-col gap-3 border-t border-[#ebe6e8] pt-4">
                      {request.status !== 'PENDING' && request.response_notes && (
                        <Field label="Response Notes">
                          <div className="bg-[#f1edee] rounded-lg px-3 py-3">
                            <p className="text-sm text-[#0b0b0b] leading-relaxed">{request.response_notes}</p>
                          </div>
                        </Field>
                      )}
                      {request.status !== 'PENDING' && request.updated_at && (
                        <Field label="Response Date">
                          <p className="text-sm text-[#0b0b0b]">{request.updated_at}</p>
                        </Field>
                      )}

                      {request.status === 'PENDING' && request.can_cancel && (
                        <button
                          onClick={() => setConfirming(true)}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#fca5a5] bg-[#fff5f5] text-[#9f0712] text-sm font-medium hover:bg-[#ffe2e2] transition-colors"
                        >
                          <X className="w-4 h-4" />
                          Cancel Request
                        </button>
                      )}

                      <button
                        onClick={handleClose}
                        className="w-full px-4 py-2.5 rounded-lg bg-[#56a09a] text-white text-base font-medium hover:bg-[#4a8f89] transition-colors"
                      >
                        Close
                      </button>
                    </div>
                  </>
                )}

                {/* ── Confirmation step ── */}
                {confirming && (
                  <>
                    <p className="text-sm text-[#717171] leading-relaxed">
                      You are about to cancel your access request for{' '}
                      <span className="font-semibold text-[#0b0b0b]">{request.resource.name}</span>.
                    </p>

                    {/* Warning callout */}
                    <div className="flex items-start gap-2.5 bg-[#fffbeb] border border-[#fde68a] rounded-lg px-3.5 py-3">
                      <svg className="w-4 h-4 text-[#d97706] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                      </svg>
                      <p className="text-xs text-[#92400e] leading-relaxed">
                        This cannot be undone. You will need to submit a new request if you change your mind.
                      </p>
                    </div>

                    {/* Type-to-confirm */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                        Type <span className="font-mono text-[#9f0712] font-bold">CANCEL</span> to confirm
                      </label>
                      <input
                        type="text"
                        value={confirmText}
                        onChange={(e) => setConfirmText(e.target.value)}
                        placeholder="CANCEL"
                        autoFocus
                        autoComplete="off"
                        className={`w-full border rounded-lg px-3 py-2.5 text-sm font-mono bg-[#fcfbfc] placeholder:text-[#c4b9bc] focus:outline-none transition-colors ${
                          confirmText === 'CANCEL'
                            ? 'border-[#9f0712] ring-1 ring-[#9f0712]/30 text-[#9f0712]'
                            : 'border-[#ebe6e8] text-[#0b0b0b] focus:border-[#717171]'
                        }`}
                      />
                    </div>

                    {/* Confirmation actions */}
                    <div className="flex gap-3 pt-1">
                      <button
                        onClick={() => { setConfirming(false); setConfirmText(''); }}
                        className="flex-1 px-4 py-2.5 rounded-lg border border-[#ebe6e8] bg-white text-[#0b0b0b] text-sm font-medium hover:bg-[#f9f8f8] transition-colors"
                      >
                        Go Back
                      </button>
                      <button
                        onClick={handleConfirmCancel}
                        disabled={confirmText !== 'CANCEL'}
                        className="flex-1 px-4 py-2.5 rounded-lg bg-[#9f0712] text-white text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed enabled:hover:bg-[#7f060e] enabled:active:bg-[#6b0510]"
                      >
                        Yes, Cancel It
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
  const [selectedRequest, setSelectedRequest] = useState<IncomingAccessRequest | null>(null);
  const [selectedSentRequest, setSelectedSentRequest] = useState<AccessRequest | null>(null);
  // Received (incoming) requests
  const {
    data: incomingData,
    isLoading: incomingLoading,
    refetch: refetchIncoming,
  } = useGetIncomingAccessRequestsQuery(undefined, { refetchOnMountOrArgChange: true });

  const incomingRequests: IncomingAccessRequest[] = incomingData?.access_requests || [];

  const [decideRequest, { isLoading: isDeciding }] = useDecideAccessRequestMutation();

  const handleDecide = async (id: string, decision: 'APPROVED' | 'DENIED', notes: string) => {
    try {
      await decideRequest({ request_id: id, request_decision: decision, response_notes: notes }).unwrap();
      await refetchIncoming();
      setSelectedRequest(null);
      toast.success(t(`dataProductsGovernance.${decision.toLowerCase()}Success`));
    } catch {
      toast.error(t('dataProductsGovernance.updateError'));
    }
  };

  // Sent (my) requests
  const {
    data: myData,
    isLoading: myLoading,
    refetch: refetchMy,
  } = useGetMyAccessRequestsQuery(undefined, { refetchOnMountOrArgChange: true });

  const myRequests: AccessRequest[] = myData?.requests || [];

  const [cancelRequest] = useCancelAccessRequestMutation();

  const handleCancelRequest = async (id: string) => {
    try {
      await cancelRequest(id).unwrap();
      await refetchMy();
    } catch {
      // request already gone or not cancellable
    }
  };

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div>
        <h1 className="text-[30px] font-bold text-[#0b0b0b] leading-9">Access Requests</h1>
        <p className="text-[#717171] text-base mt-1">
          {`Manage access requests to your data products and track requests you've sent to other data product owners.`}
        </p>
      </div>

      {/* Tabs */}
      <div className="border-b border-[#ebe6e8] flex gap-8">
        <button
          onClick={() => setActiveTab('received')}
          className={`pb-3 text-sm font-medium transition-colors ${
            activeTab === 'received'
              ? 'border-b-2 border-[#56a09a] text-[#56a09a]'
              : 'text-[#717171] hover:text-[#0b0b0b]'
          }`}
        >
          Received Requests ({incomingRequests.length})
        </button>
        <button
          onClick={() => setActiveTab('sent')}
          className={`pb-3 text-sm font-medium transition-colors ${
            activeTab === 'sent'
              ? 'border-b-2 border-[#56a09a] text-[#56a09a]'
              : 'text-[#717171] hover:text-[#0b0b0b]'
          }`}
        >
          Sent Requests ({myRequests.length})
        </button>
      </div>

      {/* ── Received Requests ────────────────────────────────── */}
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
              <div className="flex items-center justify-center py-16">
                <div className="w-6 h-6 border-2 border-[#56a09a] border-t-transparent rounded-full animate-spin" />
              </div>
            ) : incomingRequests.length === 0 ? (
              <div className="border border-[#ebe6e8] rounded-lg px-6 py-12 text-center text-[#717171] text-sm">
                No received requests
              </div>
            ) : (
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>Requester</Th>
                    <Th>Data Product</Th>
                    <Th>Request Date</Th>
                    <Th>Status</Th>
                    <Th>Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {incomingRequests.map((req, k) => (
                    <motion.tr
                      key={req.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: k * 0.04 }}
                      className="hover:bg-gray-50 transition-colors"
                    >
                      <Td>
                        <span className="font-medium">
                          {req.user.first_name} {req.user.last_name}
                        </span>
                      </Td>
                      <Td>{req.data_product}</Td>
                      <Td muted>{req.created_at}</Td>
                      <Td>
                        <StatusPill status={req.status} />
                      </Td>
                      <td className="px-6 py-4 border-b border-[#ebe6e8]">
                        <ViewDetailsButton onClick={() => setSelectedRequest(req)} />
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </TableWrapper>
            )}
          </motion.div>
        )}

        {/* ── Sent Requests ──────────────────────────────────── */}
        {activeTab === 'sent' && (
          <motion.div
            key="sent"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
          >
            {myLoading ? (
              <div className="flex items-center justify-center py-16">
                <div className="w-6 h-6 border-2 border-[#56a09a] border-t-transparent rounded-full animate-spin" />
              </div>
            ) : myRequests.length === 0 ? (
              <div className="border border-[#ebe6e8] rounded-lg px-6 py-12 text-center text-[#717171] text-sm">
                No sent requests
              </div>
            ) : (
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>Data Product</Th>
                    <Th>Owner</Th>
                    <Th>Request Date</Th>
                    <Th>Status</Th>
                    <Th>Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {myRequests.map((req, k) => (
                    <motion.tr
                      key={req.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: k * 0.04 }}
                      className="hover:bg-gray-50 transition-colors"
                    >
                      <Td>
                        <span className="font-medium">{req.resource.name}</span>
                      </Td>
                      <Td>{req.owner_name || '—'}</Td>
                      <Td muted>{req.created_at}</Td>
                      <Td>
                        <StatusPill status={req.status} />
                      </Td>
                      <td className="px-6 py-4 border-b border-[#ebe6e8]">
                        <ViewDetailsButton onClick={() => setSelectedSentRequest(req)} />
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </TableWrapper>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Request Detail Modal ──────────────────────────────── */}
      <RequestDetailModal
        request={selectedRequest}
        onClose={() => setSelectedRequest(null)}
        onDecide={handleDecide}
        isDeciding={isDeciding}
      />

      {/* ── Sent Request Detail Modal ─────────────────────────── */}
      <SentRequestDetailModal
        request={selectedSentRequest}
        onClose={() => setSelectedSentRequest(null)}
        onCancel={handleCancelRequest}
      />
    </div>
  );
}
