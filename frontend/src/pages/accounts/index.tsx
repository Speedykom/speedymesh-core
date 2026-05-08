import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import Layout from '@/common/components/Dashboard/Layout';
import TopBar from '@/common/components/Dashboard/TopBar';

const pendingInvitations = [
  {
    email: 'hello@speedykom.de',
    role: 'standard_user',
    sentDate: '2026-04-28',
    expires: '2026-05-28',
    status: 'pending' as const,
  },
  {
    email: 'hello@speedykom.de',
    role: 'standard_user',
    sentDate: '2026-04-27',
    expires: '2026-05-27',
    status: 'pending' as const,
  },
  {
    email: 'hello@speedykom.de',
    role: 'standard_user',
    sentDate: '2026-04-20',
    expires: '2026-05-20',
    status: 'expired' as const,
  },
];

const users = [
  {
    initial: 'R',
    name: 'raslen barbouche',
    username: '@Username',
    email: 'john.doe@example.com',
    status: 'Active',
    role: 'team_admin',
  },
  {
    initial: 'R',
    name: 'raslen barbouche',
    username: '@Username',
    email: 'hello@speedykom.de',
    status: 'Active',
    role: 'team_admin',
  },
  {
    initial: 'R',
    name: 'raslen barbouche',
    username: '@Username',
    email: 'hello@speedykom.de',
    status: 'Active',
    role: 'team_admin',
  },
  {
    initial: 'R',
    name: 'raslen barbouche',
    username: '@Username',
    email: 'hello@speedykom.de',
    status: 'Active',
    role: 'team_admin',
  },
];

const UserIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const BanIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="10" />
    <path d="m4.9 4.9 14.2 14.2" />
  </svg>
);

const TrashIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 6h18" />
    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    <line x1="10" x2="10" y1="11" y2="17" />
    <line x1="14" x2="14" y1="11" y2="17" />
  </svg>
);

const RoleBadge = ({ label }: { label: string }) => (
  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#a7f3d0] bg-[#ecfdf5] text-[#10b981] text-[13px] font-medium whitespace-nowrap">
    <UserIcon />
    {label}
  </span>
);

const StatusDot = ({ label }: { label: string }) => (
  <div className="flex items-center gap-2">
    <div className="w-[7px] h-[7px] rounded-full bg-[#10b981] flex-shrink-0" />
    <span className="text-[13.5px] font-medium text-[#10b981]">{label}</span>
  </div>
);

const RowActions = ({
  disableLabel,
  deleteLabel,
  onDisable,
  onDelete,
}: {
  disableLabel: string;
  deleteLabel: string;
  onDisable: () => void;
  onDelete: () => void;
}) => (
  <div className="flex items-center gap-4 sm:gap-5">
    <button
      onClick={onDisable}
      className="flex items-center gap-1.5 text-[13.5px] text-gray-500 hover:text-gray-700 transition-colors"
    >
      <BanIcon />
      <span>{disableLabel}</span>
    </button>
    <button
      onClick={onDelete}
      className="flex items-center gap-1.5 text-[13.5px] text-[#ef4444] hover:text-[#dc2626] transition-colors"
    >
      <TrashIcon />
      <span>{deleteLabel}</span>
    </button>
  </div>
);

const Avatar = ({ initial }: { initial: string }) => (
  <div className="w-10 h-10 rounded-full bg-[#5ca69e] text-white flex-shrink-0 flex items-center justify-center font-medium text-[16px]">
    {initial}
  </div>
);

function useModalFade(onClose: () => void) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const close = () => {
    setVisible(false);
    setTimeout(onClose, 200);
  };

  const closeWith = (cb: () => void) => {
    setVisible(false);
    setTimeout(cb, 200);
  };

  return { visible, close, closeWith };
}

function InviteUserModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: (email: string) => void;
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const MAX = 300;
  const { visible, close, closeWith } = useModalFade(onClose);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={close}
      />
      <div
        className={`relative bg-white rounded-2xl shadow-xl w-full max-w-[500px] overflow-hidden transition-transform duration-200 ${visible ? 'translate-y-0' : 'translate-y-3'}`}
      >
        <div className="px-6 pt-6 pb-4 border-b border-gray-100">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-[18px] font-semibold text-gray-900 leading-tight">
                {t('usersView.inviteModal.title')}
              </h2>
              <p className="text-[13.5px] text-gray-500 mt-1">
                {t('usersView.inviteModal.subtitle')}
              </p>
            </div>
            <button
              onClick={close}
              className="text-gray-400 hover:text-gray-600 transition-colors mt-0.5 flex-shrink-0"
              aria-label="Close"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
        </div>
        <div className="px-6 py-5 space-y-5">
          <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3">
            <p className="text-[13.5px] font-semibold text-blue-600">
              {t('usersView.inviteModal.roleInfo')}
            </p>
            <p className="text-[13px] text-blue-500 mt-0.5">
              {t('usersView.inviteModal.roleNote')}
            </p>
          </div>
          <div>
            <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
              {t('usersView.inviteModal.emailLabel')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
              </div>
              <input
                type="email"
                placeholder={t('usersView.inviteModal.emailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="block w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow"
              />
            </div>
          </div>
          <div>
            <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
              {t('usersView.inviteModal.messageLabel')}{' '}
              <span className="text-[13px] font-normal text-gray-400">
                {t('usersView.inviteModal.optional')}
              </span>
            </label>
            <textarea
              rows={4}
              maxLength={MAX}
              placeholder={t('usersView.inviteModal.messagePlaceholder')}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="block w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm resize-none transition-shadow"
            />
            <p className="text-[12px] text-gray-400 mt-1">
              {t('usersView.inviteModal.characters', {
                count: message.length,
                max: MAX,
              })}
            </p>
          </div>
        </div>
        <div className="px-6 pb-6 flex items-center justify-end gap-3">
          <button
            onClick={close}
            className="px-5 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            {t('usersView.inviteModal.cancel')}
          </button>
          <button
            onClick={() => {
              if (email) closeWith(() => onSuccess(email));
            }}
            className="px-5 py-2.5 rounded-lg bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[14px] font-medium transition-colors shadow-sm"
          >
            {t('usersView.inviteModal.send')}
          </button>
        </div>
      </div>
    </div>
  );
}

function FiltersModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { visible, close } = useModalFade(onClose);
  const [activeChecked, setActiveChecked] = useState(false);
  const [inactiveChecked, setInactiveChecked] = useState(false);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={close}
      />
      <div
        className={`relative bg-white rounded-2xl shadow-xl w-full max-w-[420px] overflow-hidden transition-transform duration-200 ${visible ? 'translate-y-0' : 'translate-y-3'}`}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
          <h2 className="text-[17px] font-semibold text-gray-900">
            {t('usersView.filters.title')}
          </h2>
          <button
            onClick={close}
            className="text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Close"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>
        <div className="px-6 py-5 border-b border-gray-100">
          <p className="text-[13.5px] font-semibold text-gray-700 mb-4">
            {t('usersView.filters.accountStatus')}
          </p>
          <div className="space-y-3">
            {[
              {
                label: t('usersView.filters.active'),
                checked: activeChecked,
                onChange: () => setActiveChecked((v) => !v),
              },
              {
                label: t('usersView.filters.inactive'),
                checked: inactiveChecked,
                onChange: () => setInactiveChecked((v) => !v),
              },
            ].map(({ label, checked, onChange }) => (
              <label
                key={label}
                className="flex items-center gap-3 cursor-pointer group"
              >
                <div
                  onClick={onChange}
                  className={`w-[18px] h-[18px] rounded-[4px] border-2 flex items-center justify-center flex-shrink-0 transition-colors ${checked ? 'bg-[#5ca69e] border-[#5ca69e]' : 'border-gray-300 group-hover:border-[#5ca69e]'}`}
                >
                  {checked && (
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="11"
                      height="11"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="white"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </div>
                <span className="text-[14px] text-gray-700 select-none">
                  {label}
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="px-6 py-4 flex items-center gap-3">
          <button
            onClick={() => {
              setActiveChecked(false);
              setInactiveChecked(false);
            }}
            className="flex-1 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            {t('usersView.filters.reset')}
          </button>
          <button
            onClick={close}
            className="flex-1 py-2.5 rounded-lg bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[14px] font-medium transition-colors shadow-sm"
          >
            {t('usersView.filters.apply')}
          </button>
        </div>
      </div>
    </div>
  );
}

function InviteSuccessModal({
  email,
  onClose,
}: {
  email: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { visible, close } = useModalFade(onClose);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={close}
      />
      <div
        className={`relative bg-white rounded-2xl shadow-xl w-full max-w-[440px] px-8 py-10 flex flex-col items-center text-center transition-transform duration-200 ${visible ? 'translate-y-0' : 'translate-y-3'}`}
      >
        <div className="w-16 h-16 rounded-full bg-[#5ca69e] flex items-center justify-center mb-5 shadow-md">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="white"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
        <h2 className="text-[20px] font-semibold text-gray-900 mb-2">
          {t('usersView.successModal.title')}
        </h2>
        <p className="text-[14px] text-gray-500 mb-8">
          {t('usersView.successModal.descriptionStart')}{' '}
          <span className="font-medium text-gray-700">
            &ldquo;{email}&rdquo;
          </span>{' '}
          {t('usersView.successModal.descriptionEnd')}
        </p>
        <button
          onClick={close}
          className="w-full py-3 rounded-xl bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[14.5px] font-medium transition-colors shadow-sm"
        >
          {t('usersView.successModal.viewUser')}
        </button>
      </div>
    </div>
  );
}

function DisableUserModal({
  user,
  onClose,
}: {
  user: { name: string; email: string };
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { visible, close } = useModalFade(onClose);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const startAction = () => {
    setConfirming(true);
    setProgress(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setProgress(100));
    });
    timerRef.current = setTimeout(close, 3000);
  };

  const cancelAction = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setConfirming(false);
    setProgress(0);
  };

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={confirming ? cancelAction : close}
      />
      <div
        className={`relative bg-white rounded-2xl shadow-xl w-full max-w-[440px] overflow-hidden transition-transform duration-200 ${visible ? 'translate-y-0' : 'translate-y-3'}`}
      >
        <div className="flex flex-col items-center px-8 pt-8 pb-7 text-center">
          <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mb-4">
            <BanIcon />
          </div>
          <h2 className="text-[18px] font-semibold text-gray-900 mb-2">
            {t('usersView.disableModal.title')}
          </h2>
          <p className="text-[13.5px] text-gray-500 leading-relaxed mb-1">
            {t('usersView.disableModal.description', { name: user.name })}
          </p>
          <p className="text-[12.5px] text-gray-400 mt-1">{user.email}</p>

          {confirming ? (
            <div className="w-full mt-7 space-y-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[12.5px] text-amber-600 font-medium">
                  {t('usersView.disableModal.confirming')}
                </span>
              </div>
              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full"
                  style={{
                    width: `${progress}%`,
                    transition:
                      progress === 100 ? 'width 3000ms linear' : 'none',
                  }}
                />
              </div>
              <button
                onClick={cancelAction}
                className="w-full mt-1 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                {t('usersView.disableModal.cancel')}
              </button>
            </div>
          ) : (
            <div className="flex gap-3 w-full mt-7">
              <button
                onClick={close}
                className="flex-1 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                {t('usersView.disableModal.cancel')}
              </button>
              <button
                onClick={startAction}
                className="flex-1 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[14px] font-medium transition-colors shadow-sm"
              >
                {t('usersView.disableModal.confirm')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DeleteUserModal({
  user,
  onClose,
}: {
  user: { name: string; email: string };
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { visible, close } = useModalFade(onClose);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const startAction = () => {
    setConfirming(true);
    setProgress(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setProgress(100));
    });
    timerRef.current = setTimeout(close, 3000);
  };

  const cancelAction = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setConfirming(false);
    setProgress(0);
  };

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={confirming ? cancelAction : close}
      />
      <div
        className={`relative bg-white rounded-2xl shadow-xl w-full max-w-[440px] overflow-hidden transition-transform duration-200 ${visible ? 'translate-y-0' : 'translate-y-3'}`}
      >
        <div className="flex flex-col items-center px-8 pt-8 pb-7 text-center">
          <div className="w-14 h-14 rounded-full bg-red-50 border border-red-200 flex items-center justify-center mb-4">
            <TrashIcon />
          </div>
          <h2 className="text-[18px] font-semibold text-gray-900 mb-2">
            {t('usersView.deleteModal.title')}
          </h2>
          <p className="text-[13.5px] text-gray-500 leading-relaxed mb-1">
            {t('usersView.deleteModal.description', { name: user.name })}
          </p>
          <p className="text-[12.5px] text-gray-400 mt-1">{user.email}</p>

          {confirming ? (
            <div className="w-full mt-7 space-y-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[12.5px] text-red-500 font-medium">
                  {t('usersView.deleteModal.confirming')}
                </span>
              </div>
              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#ef4444] rounded-full"
                  style={{
                    width: `${progress}%`,
                    transition:
                      progress === 100 ? 'width 3000ms linear' : 'none',
                  }}
                />
              </div>
              <button
                onClick={cancelAction}
                className="w-full mt-1 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                {t('usersView.deleteModal.cancel')}
              </button>
            </div>
          ) : (
            <div className="flex gap-3 w-full mt-7">
              <button
                onClick={close}
                className="flex-1 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                {t('usersView.deleteModal.cancel')}
              </button>
              <button
                onClick={startAction}
                className="flex-1 py-2.5 rounded-lg bg-[#ef4444] hover:bg-[#dc2626] text-white text-[14px] font-medium transition-colors shadow-sm"
              >
                {t('usersView.deleteModal.confirm')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const Bone = ({ className }: { className: string }) => (
  <div className={`bg-gray-200 rounded animate-pulse ${className}`} />
);

function AllUsersSkeleton() {
  return (
    <>
      <div className="md:hidden divide-y divide-gray-100">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Bone className="w-10 h-10 rounded-full flex-shrink-0" />
                <div className="space-y-1.5">
                  <Bone className="h-3 w-28" />
                  <Bone className="h-3 w-16" />
                </div>
              </div>
              <div className="flex gap-3">
                <Bone className="h-3 w-14" />
                <Bone className="h-3 w-12" />
              </div>
            </div>
            <div className="pl-[52px] space-y-2">
              <Bone className="h-3 w-44" />
              <Bone className="h-3 w-14" />
              <Bone className="h-6 w-24 rounded-md" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden md:block">
        <div className="grid grid-cols-5 gap-4 px-6 py-4 bg-[#fafafa] border-b border-gray-200">
          {['w-14', 'w-10', 'w-12', 'w-16', 'w-14'].map((w, i) => (
            <Bone key={i} className={`h-3 ${w}`} />
          ))}
        </div>
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="grid grid-cols-5 gap-4 items-center px-6 py-4 border-b border-gray-100 last:border-0"
          >
            <div className="flex items-center gap-3">
              <Bone className="w-10 h-10 rounded-full flex-shrink-0" />
              <div className="space-y-1.5">
                <Bone className="h-3 w-20" />
                <Bone className="h-3 w-14" />
              </div>
            </div>
            <Bone className="h-3 w-36" />
            <Bone className="h-3 w-12" />
            <Bone className="h-6 w-24 rounded-md" />
            <div className="flex gap-4">
              <Bone className="h-3 w-14" />
              <Bone className="h-3 w-12" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function PendingInvitationsSkeleton() {
  return (
    <>
      <div className="md:hidden divide-y divide-gray-100">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Bone className="w-4 h-4 rounded flex-shrink-0" />
                <Bone className="h-3 w-40" />
              </div>
              <Bone className="h-6 w-20 rounded-md flex-shrink-0" />
            </div>
            <div className="pl-5 space-y-2">
              <Bone className="h-6 w-24 rounded-md" />
              <Bone className="h-3 w-28" />
              <Bone className="h-3 w-28" />
              <div className="flex gap-4 pt-1">
                <Bone className="h-3 w-16" />
                <Bone className="h-3 w-14" />
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="hidden md:block">
        <div className="grid grid-cols-6 gap-4 px-6 py-4 bg-[#fafafa] border-b border-gray-200">
          {['w-16', 'w-10', 'w-18', 'w-14', 'w-12', 'w-14'].map((w, i) => (
            <Bone key={i} className={`h-3 ${w}`} />
          ))}
        </div>
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="grid grid-cols-6 gap-4 items-center px-6 py-4 border-b border-gray-100 last:border-0"
          >
            <div className="flex items-center gap-2">
              <Bone className="w-4 h-4 rounded flex-shrink-0" />
              <Bone className="h-3 w-36" />
            </div>
            <Bone className="h-6 w-24 rounded-md" />
            <div className="flex items-center gap-1.5">
              <Bone className="w-4 h-4 rounded flex-shrink-0" />
              <Bone className="h-3 w-20" />
            </div>
            <Bone className="h-3 w-20" />
            <Bone className="h-6 w-20 rounded-md" />
            <div className="flex gap-4">
              <Bone className="h-3 w-14" />
              <Bone className="h-3 w-12" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function AccountsPageSkeleton({
  activeTab,
}: {
  activeTab: 'allUsers' | 'pendingInvitations';
}) {
  return (
    <div>
      <div className="max-w-[1200px] mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <Bone className="h-10 w-full sm:max-w-[500px]" />
          <div className="flex gap-3">
            <Bone className="h-10 w-28" />
            <Bone className="h-10 w-24" />
          </div>
        </div>
        <div className="flex gap-8 border-b border-gray-200 mb-6 pb-px">
          <Bone className="h-4 w-20 mb-3" />
          <Bone className="h-4 w-36 mb-3" />
        </div>
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
          {activeTab === 'allUsers' ? (
            <AllUsersSkeleton />
          ) : (
            <PendingInvitationsSkeleton />
          )}
          <div className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-gray-100">
            <Bone className="h-3 w-40 order-2 sm:order-1" />
            <div className="flex gap-2 order-1 sm:order-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Bone key={i} className="w-[34px] h-[34px] rounded-lg" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AccountsPage() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'allUsers' | 'pendingInvitations'>(
    'allUsers'
  );
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showFiltersModal, setShowFiltersModal] = useState(false);
  const [invitedEmail, setInvitedEmail] = useState('');
  const [disableTarget, setDisableTarget] = useState<(typeof users)[0] | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<(typeof users)[0] | null>(
    null
  );

  useEffect(() => {
    const id = setTimeout(() => setLoading(false), 1500);
    return () => clearTimeout(id);
  }, []);

  const disableLabel = t('usersView.actions.disable');
  const deleteLabel = t('usersView.actions.delete');
  const activeLabel = t('usersView.statusBadge.active');
  const roleLabel = t('roleLabels.team_admin');

  return (
    <Layout>
      <TopBar route="accounts" />
      {showInviteModal && (
        <InviteUserModal
          onClose={() => setShowInviteModal(false)}
          onSuccess={(email) => {
            setInvitedEmail(email);
            setShowInviteModal(false);
          }}
        />
      )}
      {showFiltersModal && (
        <FiltersModal onClose={() => setShowFiltersModal(false)} />
      )}
      {invitedEmail && (
        <InviteSuccessModal
          email={invitedEmail}
          onClose={() => setInvitedEmail('')}
        />
      )}
      {disableTarget && (
        <DisableUserModal
          user={disableTarget}
          onClose={() => setDisableTarget(null)}
        />
      )}
      {deleteTarget && (
        <DeleteUserModal
          user={deleteTarget}
          onClose={() => setDeleteTarget(null)}
        />
      )}
      {loading && <AccountsPageSkeleton activeTab={activeTab} />}
      <div
        className={`transition-opacity duration-500 ${loading ? 'opacity-0 absolute' : 'opacity-100'}`}
      >
        <div className="max-w-[1200px] mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <div className="relative w-full sm:flex-1 sm:max-w-[700px]">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </div>
              <input
                type="text"
                placeholder={t('usersView.searchPlaceholder')}
                className="block w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 transition-shadow shadow-sm"
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowInviteModal(true)}
                className="flex-1 sm:flex-none bg-[#5ca69e] hover:bg-[#4f928a] text-white px-4 py-2.5 rounded-lg text-[14px] font-medium transition-colors shadow-sm whitespace-nowrap"
              >
                {t('usersView.newUserButton')}
              </button>
              <button
                onClick={() => setShowFiltersModal(true)}
                className="flex-1 sm:flex-none bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 px-4 py-2.5 rounded-lg text-[14px] font-medium flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                </svg>
                {t('usersView.filtersButton')}
              </button>
            </div>
          </div>

          <div className="flex gap-5 sm:gap-8 border-b border-gray-200 mb-6 overflow-x-auto scrollbar-none">
            {(
              [
                { key: 'allUsers', count: 12 },
                { key: 'pendingInvitations', count: pendingInvitations.length },
              ] as const
            ).map(({ key, count }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  className={`flex items-center gap-2 sm:gap-2.5 pb-3 sm:pb-3.5 border-b-2 flex-shrink-0 transition-colors ${active ? 'border-[#5ca69e] text-[#5ca69e]' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                >
                  <span className="text-[13.5px] sm:text-[14.5px] font-medium">
                    {t(`usersView.tabs.${key}`)}
                  </span>
                  <span
                    className={`py-0.5 px-2 rounded-md text-[11px] sm:text-[12px] font-semibold ${active ? 'bg-[#eef5f4] text-[#5ca69e]' : 'bg-gray-100 text-gray-500'}`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
            {activeTab === 'pendingInvitations' && (
              <>
                <div className="md:hidden divide-y divide-gray-100">
                  {pendingInvitations.map((inv, i) => {
                    const isPending = inv.status === 'pending';
                    return (
                      <div
                        key={i}
                        className="p-4 hover:bg-gray-50/50 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              width="15"
                              height="15"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="text-gray-400 flex-shrink-0"
                            >
                              <rect width="20" height="16" x="2" y="4" rx="2" />
                              <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                            </svg>
                            <span className="text-[13px] text-gray-700 font-medium break-all">
                              {inv.email}
                            </span>
                          </div>
                          <span
                            className={`text-[12px] font-semibold px-2.5 py-1 rounded-md flex-shrink-0 ${isPending ? 'bg-yellow-50 text-yellow-600 border border-yellow-200' : 'bg-red-50 text-red-500 border border-red-200'}`}
                          >
                            {t(`usersView.invitations.status.${inv.status}`)}
                          </span>
                        </div>
                        <div className="space-y-2 pl-5">
                          <div className="flex items-center gap-2">
                            <span className="text-[12px] text-gray-400 w-20 flex-shrink-0">
                              {t('usersView.invitations.role')}
                            </span>
                            <RoleBadge label={inv.role} />
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[12px] text-gray-400 w-20 flex-shrink-0">
                              {t('usersView.invitations.sentDate')}
                            </span>
                            <span className="text-[13px] text-gray-600">
                              {inv.sentDate}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[12px] text-gray-400 w-20 flex-shrink-0">
                              {t('usersView.invitations.expires')}
                            </span>
                            <span className="text-[13px] text-gray-600">
                              {inv.expires}
                            </span>
                          </div>
                          <div className="flex items-center gap-4 pt-1">
                            <button
                              disabled={!isPending}
                              className={`flex items-center gap-1.5 text-[13px] transition-colors ${isPending ? 'text-[#5ca69e] hover:text-[#4f928a]' : 'text-gray-300 cursor-not-allowed'}`}
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                <path d="M3 3v5h5" />
                              </svg>
                              {t('usersView.invitations.resend')}
                            </button>
                            <button className="flex items-center gap-1.5 text-[13px] text-[#ef4444] hover:text-[#dc2626] transition-colors">
                              <TrashIcon />
                              {t('usersView.invitations.cancel')}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#fafafa] border-b border-gray-200">
                      <tr>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[26%]">
                          {t('usersView.invitations.email')}
                        </th>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[18%]">
                          {t('usersView.invitations.role')}
                        </th>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[15%]">
                          {t('usersView.invitations.sentDate')}
                        </th>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[14%]">
                          {t('usersView.invitations.expires')}
                        </th>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[13%]">
                          {t('usersView.table.status')}
                        </th>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[14%]">
                          {t('usersView.table.actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {pendingInvitations.map((inv, i) => {
                        const isPending = inv.status === 'pending';
                        return (
                          <tr
                            key={i}
                            className="hover:bg-gray-50/50 transition-colors"
                          >
                            <td className="py-4 px-4 lg:px-6 align-middle">
                              <div className="flex items-center gap-2">
                                <svg
                                  xmlns="http://www.w3.org/2000/svg"
                                  width="15"
                                  height="15"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  className="text-gray-400 flex-shrink-0"
                                >
                                  <rect
                                    width="20"
                                    height="16"
                                    x="2"
                                    y="4"
                                    rx="2"
                                  />
                                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                                </svg>
                                <span className="text-[14px] text-gray-700 break-all">
                                  {inv.email}
                                </span>
                              </div>
                            </td>
                            <td className="py-4 px-4 lg:px-6 align-middle">
                              <RoleBadge label={inv.role} />
                            </td>
                            <td className="py-4 px-4 lg:px-6 align-middle">
                              <div className="flex items-center gap-1.5 text-[13.5px] text-gray-500">
                                <svg
                                  xmlns="http://www.w3.org/2000/svg"
                                  width="14"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  className="text-gray-400 flex-shrink-0"
                                >
                                  <rect
                                    width="18"
                                    height="18"
                                    x="3"
                                    y="4"
                                    rx="2"
                                    ry="2"
                                  />
                                  <line x1="16" x2="16" y1="2" y2="6" />
                                  <line x1="8" x2="8" y1="2" y2="6" />
                                  <line x1="3" x2="21" y1="10" y2="10" />
                                </svg>
                                {inv.sentDate}
                              </div>
                            </td>
                            <td className="py-4 px-4 lg:px-6 align-middle">
                              <span className="text-[13.5px] text-gray-500">
                                {inv.expires}
                              </span>
                            </td>
                            <td className="py-4 px-4 lg:px-6 align-middle">
                              <span
                                className={`inline-flex items-center px-2.5 py-1 rounded-md text-[12.5px] font-semibold border ${isPending ? 'bg-yellow-50 text-yellow-600 border-yellow-200' : 'bg-red-50 text-red-500 border-red-200'}`}
                              >
                                {t(
                                  `usersView.invitations.status.${inv.status}`
                                )}
                              </span>
                            </td>
                            <td className="py-4 px-4 lg:px-6 align-middle">
                              <div className="flex items-center gap-4">
                                <button
                                  disabled={!isPending}
                                  className={`flex items-center gap-1.5 text-[13.5px] transition-colors ${isPending ? 'text-[#5ca69e] hover:text-[#4f928a]' : 'text-gray-300 cursor-not-allowed'}`}
                                >
                                  <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    width="14"
                                    height="14"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  >
                                    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                    <path d="M3 3v5h5" />
                                  </svg>
                                  {t('usersView.invitations.resend')}
                                </button>
                                <button className="flex items-center gap-1.5 text-[13.5px] text-[#ef4444] hover:text-[#dc2626] transition-colors">
                                  <TrashIcon />
                                  {t('usersView.invitations.cancel')}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {activeTab === 'allUsers' && (
              <>
                <div className="md:hidden divide-y divide-gray-100">
                  {users.map((user, i) => (
                    <div
                      key={i}
                      className="p-4 hover:bg-gray-50/50 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar initial={user.initial} />
                          <div className="min-w-0">
                            <p className="text-[14px] font-medium text-gray-900 leading-tight truncate">
                              {user.name}
                            </p>
                            <p className="text-[13px] text-gray-400 mt-0.5">
                              {user.username}
                            </p>
                          </div>
                        </div>
                        <RowActions
                          disableLabel={disableLabel}
                          deleteLabel={deleteLabel}
                          onDisable={() => setDisableTarget(user)}
                          onDelete={() => setDeleteTarget(user)}
                        />
                      </div>
                      <div className="space-y-2 pl-[52px]">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[12px] text-gray-400 w-14 flex-shrink-0">
                            {t('usersView.table.email')}
                          </span>
                          <span className="text-[13px] text-gray-600 break-all">
                            {user.email}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] text-gray-400 w-14 flex-shrink-0">
                            {t('usersView.table.status')}
                          </span>
                          <StatusDot label={activeLabel} />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] text-gray-400 w-14 flex-shrink-0">
                            {t('usersView.table.role')}
                          </span>
                          <RoleBadge label={roleLabel} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[640px]">
                    <thead className="bg-[#fafafa] border-b border-gray-200">
                      <tr>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[25%]">
                          {t('usersView.table.Profile')}
                        </th>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[30%]">
                          {t('usersView.table.email')}
                        </th>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[15%]">
                          {t('usersView.table.status')}
                        </th>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[15%]">
                          {t('usersView.table.userRole')}
                        </th>
                        <th className="py-4 px-4 lg:px-6 text-[13px] font-medium text-gray-500 w-[15%]">
                          {t('usersView.table.actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {users.map((user, i) => (
                        <tr
                          key={i}
                          className="hover:bg-gray-50/50 transition-colors"
                        >
                          <td className="py-4 px-4 lg:px-6 align-middle">
                            <div className="flex items-center gap-3">
                              <Avatar initial={user.initial} />
                              <div className="flex flex-col min-w-0">
                                <span className="text-[14px] font-medium text-gray-900 leading-tight truncate">
                                  {user.name}
                                </span>
                                <span className="text-[13px] text-gray-400 mt-1">
                                  {user.username}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-4 lg:px-6 align-middle">
                            <span className="text-[14px] text-gray-500 break-all">
                              {user.email}
                            </span>
                          </td>
                          <td className="py-4 px-4 lg:px-6 align-middle">
                            <StatusDot label={activeLabel} />
                          </td>
                          <td className="py-4 px-4 lg:px-6 align-middle">
                            <RoleBadge label={roleLabel} />
                          </td>
                          <td className="py-4 px-4 lg:px-6 align-middle">
                            <RowActions
                              disableLabel={disableLabel}
                              deleteLabel={deleteLabel}
                              onDisable={() => setDisableTarget(user)}
                              onDelete={() => setDeleteTarget(user)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="border-t border-gray-100 px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white">
                  <div className="text-[13px] sm:text-[14px] text-gray-500 order-2 sm:order-1">
                    {t('usersView.pagination', { from: 1, to: 4, total: 20 })}
                  </div>
                  <div className="flex items-center gap-2 order-1 sm:order-2">
                    <button className="w-[34px] h-[34px] flex items-center justify-center rounded-lg border border-gray-200 text-gray-400 hover:bg-gray-50 transition-colors shadow-sm">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m15 18-6-6 6-6" />
                      </svg>
                    </button>
                    <button className="w-[34px] h-[34px] flex items-center justify-center rounded-lg bg-[#5ca69e] text-white text-[14px] font-medium shadow-sm">
                      1
                    </button>
                    <button className="w-[34px] h-[34px] flex items-center justify-center rounded-lg text-gray-600 hover:bg-gray-50 text-[14px] font-medium transition-colors">
                      2
                    </button>
                    <button className="w-[34px] h-[34px] flex items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors shadow-sm">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m9 18 6-6-6-6" />
                      </svg>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
