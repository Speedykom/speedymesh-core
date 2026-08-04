import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Users, ChevronDown, Plus, Search } from 'lucide-react';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { Unauthorized } from '@/common/components/ui/Unauth';
import {
  useListAccountsQuery,
  useGetRealmRoleOfUserQuery,
  useListInvitationsQuery,
  useListOrganizationsQuery,
  useListTeamsQuery,
  useSendInvitationMutation,
  useCreateTeamMutation,
  useCreateOrganizationMutation,
  useCancelInvitationMutation,
  useResendInvitationMutation,
} from '@/modules/admin/admin';
import {
  useDisableUserMutation,
  useDeleteUserPermanentlyMutation,
  useEnableUserMutation,
  useGetCurrentUserTeamsQuery,
} from '@/modules/user/user';
import EntityTable, { type Column } from '@/common/components/ui/EntityTable';
import { InlineCreator } from '@/common/components/SuperAdmin/shared/InlineCreator';
import { ActionCard } from '@/common/components/SuperAdmin/shared/ActionCard';
import { ModalShell } from '@/common/components/ui/ModalShell';
import { EMAIL_RE } from '@/common/components/SuperAdmin/shared/types';

const ROLE_INVITE_PERMISSIONS: Record<string, string[]> = {
  super_admin: ['organization_admin'],
  organization_admin: ['team_admin'],
  team_admin: ['standard_user'],
};

type UserTarget = { id: string; name: string; email: string };

type SelectOption = {
  value: string;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
  badge?: { label: string; color: 'green' | 'amber' | 'blue' };
};

const BADGE_STYLES = {
  green: 'bg-emerald-50 border border-emerald-200 text-emerald-700',
  amber: 'bg-amber-50 border border-amber-200 text-amber-700',
  blue: 'bg-blue-50 border border-blue-200 text-blue-700',
};

function CustomSelect({
  options,
  value,
  onChange,
  placeholder,
  disabled,
  empty,
  searchPlaceholder,
}: {
  options: SelectOption[];
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  disabled?: boolean;
  empty?: string;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.sublabel?.toLowerCase().includes(q)
    );
  }, [options, query]);

  return (
    <div ref={ref}>
      <button
        type="button"
        onClick={() => {
          if (!disabled) {
            setOpen((v) => !v);
            setQuery('');
          }
        }}
        className={`w-full flex items-center justify-between px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] shadow-sm outline-none hover:border-gray-300 transition-colors ${
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        <span
          className={`flex items-center gap-2 ${selected ? 'text-gray-900' : 'text-gray-400'}`}
        >
          {selected?.icon && (
            <span className="text-gray-500 flex-shrink-0">{selected.icon}</span>
          )}
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          size={16}
          className={`text-gray-400 flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="mt-1 border border-gray-200 rounded-xl bg-white overflow-hidden shadow-sm">
          <div className="px-3 py-2 border-b border-gray-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder ?? 'Search...'}
                className="w-full pl-9 pr-3 py-2 text-[14px] text-gray-900 placeholder-gray-400 border border-gray-200 rounded-lg outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e]"
              />
            </div>
          </div>
          <ul className="max-h-52 overflow-y-auto divide-y divide-gray-50">
            {filtered.length === 0 ? (
              <li className="px-4 py-3 text-[13.5px] text-gray-500">{empty}</li>
            ) : (
              filtered.map((opt) => (
                <li
                  key={opt.value}
                  onClick={() => {
                    onChange(opt.value);
                    setQuery('');
                    setOpen(false);
                  }}
                  className={`px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors ${
                    opt.value === value ? 'bg-[#eff6f5]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {opt.icon && (
                        <span
                          className={`flex-shrink-0 ${opt.value === value ? 'text-[#5ca69e]' : 'text-gray-400'}`}
                        >
                          {opt.icon}
                        </span>
                      )}
                      <span
                        className={`text-[13.5px] truncate ${
                          opt.value === value
                            ? 'text-[#5ca69e] font-medium'
                            : 'text-gray-900'
                        }`}
                      >
                        {opt.label}
                      </span>
                    </div>
                    {opt.badge && (
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full flex-shrink-0 whitespace-nowrap ${BADGE_STYLES[opt.badge.color]}`}
                      >
                        {opt.badge.label}
                      </span>
                    )}
                  </div>
                  {opt.sublabel && (
                    <div className="text-[12px] text-gray-400 mt-0.5">
                      {opt.sublabel}
                    </div>
                  )}
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

const PAGE_SIZE = 10;
const INV_PAGE_SIZE = 10;

function useDebounce(value: string, delay: number) {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
}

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

const CircleCheckIcon = () => (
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
    <path d="m9 12 2 2 4-4" />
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

const ShieldIcon = () => (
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
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);

const OrgBuildingIcon = () => (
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
    <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
    <path d="M9 22v-4h6v4" />
    <path d="M8 6h.01" />
    <path d="M16 6h.01" />
    <path d="M12 6h.01" />
    <path d="M12 10h.01" />
    <path d="M12 14h.01" />
    <path d="M16 10h.01" />
    <path d="M16 14h.01" />
    <path d="M8 10h.01" />
    <path d="M8 14h.01" />
  </svg>
);

const ROLE_BADGE_CONFIG: Record<
  string,
  { containerClass: string; icon: React.ReactNode }
> = {
  super_admin: {
    containerClass: 'border-violet-200 bg-violet-50 text-violet-600',
    icon: <ShieldIcon />,
  },
  organization_admin: {
    containerClass: 'border-blue-200 bg-blue-50 text-blue-600',
    icon: <OrgBuildingIcon />,
  },
  team_admin: {
    containerClass: 'border-emerald-200 bg-emerald-50 text-emerald-600',
    icon: <UserIcon />,
  },
  standard_user: {
    containerClass: 'border-gray-300 bg-gray-50 text-gray-500',
    icon: <UserIcon />,
  },
};

const RoleBadge = ({ role, label }: { role: string; label: string }) => {
  const cfg = ROLE_BADGE_CONFIG[role] ?? {
    containerClass: 'border-gray-200 bg-gray-50 text-gray-400',
    icon: <UserIcon />,
  };
  return (
    <span
      title={label}
      className={`inline-flex max-w-full items-center gap-1.5 px-2.5 py-1 rounded-full border text-[13px] font-medium ${cfg.containerClass}`}
    >
      <span className="flex-shrink-0">{cfg.icon}</span>
      <span className="truncate">{label}</span>
    </span>
  );
};

const StatusBadge = ({ enabled }: { enabled: boolean }) => (
  <div className="flex items-center gap-2">
    <div
      className={`w-[7px] h-[7px] rounded-full flex-shrink-0 ${enabled ? 'bg-[#10b981]' : 'bg-[#ef4444]'}`}
    />
    <span
      className={`text-[13.5px] font-medium ${enabled ? 'text-[#10b981]' : 'text-[#ef4444]'}`}
    >
      {enabled ? 'Active' : 'Disabled'}
    </span>
  </div>
);

const RowActions = ({
  isEnabled,
  enableLabel,
  disableLabel,
  deleteLabel,
  isSuperAdmin,
  onEnable,
  onDisable,
  onDelete,
}: {
  isEnabled: boolean;
  enableLabel: string;
  disableLabel: string;
  deleteLabel: string;
  isSuperAdmin: boolean;
  onEnable: () => void;
  onDisable: () => void;
  onDelete: () => void;
}) => (
  <div className="flex items-center gap-2">
    <button
      onClick={isEnabled ? onDisable : onEnable}
      disabled={isSuperAdmin}
      title={isEnabled ? disableLabel : enableLabel}
      aria-label={isEnabled ? disableLabel : enableLabel}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
        isSuperAdmin
          ? 'text-gray-300 cursor-not-allowed'
          : isEnabled
            ? 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'
            : 'text-[#10b981] hover:bg-emerald-50 hover:text-[#059669]'
      }`}
    >
      {isEnabled ? <BanIcon /> : <CircleCheckIcon />}
    </button>
    <button
      onClick={onDelete}
      disabled={isSuperAdmin}
      title={deleteLabel}
      aria-label={deleteLabel}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${isSuperAdmin ? 'text-gray-300 cursor-not-allowed' : 'text-[#ef4444] hover:bg-red-50 hover:text-[#dc2626]'}`}
    >
      <TrashIcon />
    </button>
  </div>
);

const Avatar = ({ initial }: { initial: string }) => (
  <div className="w-10 h-10 rounded-full bg-[#5ca69e] text-white flex-shrink-0 flex items-center justify-center font-medium text-[16px]">
    {initial.toUpperCase()}
  </div>
);

function TruncatedText({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  return (
    <span title={text} className={`truncate block cursor-help ${className}`}>
      {text}
    </span>
  );
}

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
  allowedRoles,
  currentUserRole,
}: {
  onClose: () => void;
  onSuccess: (email: string) => void;
  allowedRoles: string[];
  currentUserRole: string;
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [emailFormatError, setEmailFormatError] = useState('');
  const role = allowedRoles[0] ?? '';
  const [targetId, setTargetId] = useState('');
  const [message, setMessage] = useState('');
  const [lang, setLang] = useState<'EN' | 'FR'>('EN');
  const [apiError, setApiError] = useState('');
  const [orgError, setOrgError] = useState('');
  const [orgMode, setOrgMode] = useState<'select' | 'create' | null>(null);
  const [pendingNewOrg, setPendingNewOrg] = useState(false);
  const [pendingOrgName, setPendingOrgName] = useState('');
  const [teamMode, setTeamMode] = useState<'select' | 'create' | null>(null);
  const [pendingTeamName, setPendingTeamName] = useState('');
  const [pendingTeamOrg, setPendingTeamOrg] = useState('');
  const [pendingNewTeam, setPendingNewTeam] = useState(false);
  const [isCreatingTeam, setIsCreatingTeam] = useState(false);
  const [teamError, setTeamError] = useState('');
  const [isCreatingOrg, setIsCreatingOrg] = useState(false);
  const [sendInvitation, { isLoading }] = useSendInvitationMutation();
  const [createTeam] = useCreateTeamMutation();
  const [createOrganization] = useCreateOrganizationMutation();

  const { data: orgsRaw } = useListOrganizationsQuery();
  const { data: teamsRaw } = useListTeamsQuery();
  const { data: currentUserTeamsRaw } = useGetCurrentUserTeamsQuery();

  // orgs without any admin — used by super_admin inviting org_admin
  const orgsWithoutAdmin = useMemo<SelectOption[]>(() => {
    const all = (orgsRaw as any)?.organizations ?? [];
    return all
      .filter((o: any) => o.organization_admin === null)
      .map((o: any) => ({
        value: o.id,
        label: o.name,
        badge: {
          label: t('editTeamSidebar.available'),
          color: 'green' as const,
        },
      }));
  }, [orgsRaw, t]);

  // teams for the invite target — /teams/ is already scoped to the current user's org
  const teamsForInvite = useMemo<SelectOption[]>(() => {
    const all = (teamsRaw as any)?.teams ?? [];
    return all
      .filter((team: any) => !team.attributes?.team_admin?.length)
      .map((team: any) => ({
        value: team.id,
        label: team.name,
        badge: {
          label: t('editTeamSidebar.available'),
          color: 'green' as const,
        },
      }));
  }, [teamsRaw, t]);

  const existingTeamNames = useMemo<string[]>(() => {
    const all = (teamsRaw as any)?.teams ?? [];
    return all.map((t: any) => t.name as string);
  }, [teamsRaw]);

  // team admin's own teams — used when they invite a standard_user
  const myTeams = useMemo<SelectOption[]>(() => {
    const all = (currentUserTeamsRaw as any)?.teams ?? [];
    return all.map((t: any) => ({
      value: t.id,
      label: t.name,
      sublabel: t.organization ?? '',
    }));
  }, [currentUserTeamsRaw]);

  // auto select the team admin's team
  useEffect(() => {
    if (currentUserRole === 'team_admin' && myTeams.length > 0) {
      setTargetId(myTeams[0].value);
    }
  }, [currentUserRole, myTeams]);

  const roleLabel = t(`roleLabels.${role}`, { defaultValue: role });

  const roleNoteMap: Record<string, string> = {
    super_admin: t('usersView.inviteModal.noteForSuperAdmin'),
    organization_admin: t('usersView.inviteModal.noteForOrgAdmin'),
    team_admin: t('usersView.inviteModal.noteForTeamAdmin'),
  };
  const roleNote = roleNoteMap[currentUserRole] ?? '';

  const handleSend = async () => {
    if (!email || !role) return;
    if (!EMAIL_RE.test(email.trim())) {
      setEmailFormatError(t('usersView.inviteModal.invalidEmail'));
      return;
    }
    if (showOrgSelector && !targetId) {
      setOrgError(t('usersView.inviteModal.orgRequired'));
      return;
    }
    setApiError('');
    setOrgError('');
    setTeamError('');

    let resolvedTargetId = targetId;

    if (targetId === '__new_org__') {
      setIsCreatingOrg(true);
      try {
        const result = await createOrganization({
          body: { name: pendingOrgName },
        }).unwrap();
        resolvedTargetId = result.id;
      } catch (err: any) {
        setOrgError(t('usersView.inviteModal.errorOrgCreate'));
        setIsCreatingOrg(false);
        return;
      }
      setIsCreatingOrg(false);
    }

    if (targetId === '__new_team__') {
      setIsCreatingTeam(true);
      try {
        const result = await createTeam({
          team_name: pendingTeamName,
          organization_name: pendingTeamOrg,
        } as any).unwrap();
        resolvedTargetId = result?.id ?? result?.created_group?.id ?? '';
      } catch (err: any) {
        setTeamError(t('usersView.inviteModal.errorTeamCreate'));
        setIsCreatingTeam(false);
        return;
      }
      setIsCreatingTeam(false);
    }

    try {
      const payload: {
        email: string;
        role: string;
        lang?: string;
        target_id?: string;
        message?: string;
      } = { email, role, lang };
      if (
        resolvedTargetId &&
        resolvedTargetId !== '__new_team__' &&
        resolvedTargetId !== '__new_org__'
      )
        payload.target_id = resolvedTargetId;
      if (message.trim()) payload.message = message.trim();
      await sendInvitation(payload).unwrap();
      onSuccess(email);
    } catch (err: any) {
      const isEmailExists =
        err?.status === 409 ||
        err?.data?.error?.toLowerCase().includes('already exists');
      setApiError(
        t(
          isEmailExists
            ? 'usersView.inviteModal.errorEmailExists'
            : 'usersView.inviteModal.errorSend'
        )
      );
    }
  };

  const showOrgSelector = role === 'organization_admin';
  const showTeamSelectorForAdmin = role === 'team_admin';

  return (
    <ModalShell
      isOpen
      onClose={onClose}
      title={t('usersView.inviteModal.title')}
      subtitle={t('usersView.inviteModal.subtitle')}
      footer={
        <>
          <button
            onClick={onClose}
            disabled={isLoading}
            className="px-5 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            {t('usersView.inviteModal.cancel')}
          </button>
          <button
            onClick={handleSend}
            disabled={
              isLoading ||
              isCreatingTeam ||
              isCreatingOrg ||
              !email ||
              !!emailFormatError ||
              !EMAIL_RE.test(email.trim()) ||
              orgMode === 'create' ||
              teamMode === 'create' ||
              (showOrgSelector && !targetId)
            }
            className="px-5 py-2.5 rounded-lg bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[14px] font-medium transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading
              ? t('usersView.inviteModal.sending')
              : t('usersView.inviteModal.send')}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Role info banner */}
        <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3">
          <p className="text-[13.5px] font-semibold text-blue-700">
            {t('usersView.inviteModal.roleInfo')}: {roleLabel}
          </p>
          <p className="text-[13px] text-blue-500 mt-0.5">{roleNote}</p>
        </div>

        {/* Email Address */}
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
              onChange={(e) => {
                setEmail(e.target.value);
                setApiError('');
                if (emailFormatError) setEmailFormatError('');
              }}
              onBlur={() => {
                const trimmed = email.trim();
                if (trimmed && !EMAIL_RE.test(trimmed)) {
                  setEmailFormatError(t('usersView.inviteModal.invalidEmail'));
                } else {
                  setEmailFormatError('');
                }
              }}
              className={`block w-full pl-10 pr-4 py-2.5 bg-white border rounded-lg text-[14px] text-gray-900 outline-none placeholder-gray-400 shadow-sm transition-shadow ${
                emailFormatError
                  ? 'border-red-400 focus:border-red-400 focus:ring-1 focus:ring-red-300'
                  : 'border-gray-200 focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e]'
              }`}
            />
          </div>
          {(emailFormatError || apiError) && (
            <p className="text-[12.5px] text-red-500 mt-1.5">
              {emailFormatError || apiError}
            </p>
          )}
        </div>

        {/* Invitation Message */}
        <div>
          <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
            {t('usersView.inviteModal.messageLabel')}{' '}
            <span className="text-gray-400 text-[12px] font-normal">
              {t('usersView.inviteModal.optional')}
            </span>
          </label>
          <textarea
            placeholder={t('usersView.inviteModal.messagePlaceholder')}
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, 300))}
            rows={4}
            className="block w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow resize-none"
          />
          <p className="text-[12px] text-gray-400 mt-1">
            {t('usersView.inviteModal.characters', {
              count: message.length,
              max: 300,
            })}
          </p>
        </div>

        <div>
          <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
            {t('usersView.inviteModal.langLabel')}
          </label>
          <div className="flex gap-2">
            {(['EN', 'FR'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={`flex-1 py-2 rounded-lg border text-[13.5px] font-medium transition-colors ${
                  lang === l
                    ? 'bg-[#5ca69e] border-[#5ca69e] text-white shadow-sm'
                    : 'bg-white border-gray-200 text-gray-600 hover:border-[#5ca69e] hover:text-[#5ca69e]'
                }`}
              >
                {l === 'EN'
                  ? t('usersView.inviteModal.langEN')
                  : t('usersView.inviteModal.langFR')}
              </button>
            ))}
          </div>
        </div>

        {/* Organisation selector (super_admin → org_admin) */}
        {showOrgSelector && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[13.5px] font-medium text-gray-700">
                {t('usersView.inviteModal.orgLabel')}{' '}
                <span className="text-red-500">*</span>
              </label>
              {(orgMode !== null || pendingNewOrg) && (
                <button
                  type="button"
                  onClick={() => {
                    setOrgMode(null);
                    setTargetId('');
                    setPendingNewOrg(false);
                    setPendingOrgName('');
                    setOrgError('');
                  }}
                  className="text-[12.5px] text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {t('editTeamSidebar.cancelChange')}
                </button>
              )}
            </div>

            {pendingNewOrg ? (
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg">
                <span className="text-[14px] text-gray-900">
                  {pendingOrgName}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#56a09a] font-semibold uppercase tracking-wide">
                    {t('usersView.inviteModal.newOrg')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetId('');
                      setPendingNewOrg(false);
                      setPendingOrgName('');
                      setOrgMode(null);
                    }}
                    className="text-gray-400 hover:text-gray-600 transition-colors text-lg leading-none"
                  >
                    ×
                  </button>
                </div>
              </div>
            ) : orgMode === null ? (
              <div className="flex gap-2">
                <ActionCard
                  icon={<Building2 size={16} />}
                  title={t('usersView.inviteModal.orgLabel')}
                  description={t('usersView.inviteModal.selectOrgDesc')}
                  color="#56a09a"
                  onClick={() => setOrgMode('select')}
                />
                <ActionCard
                  icon={<Plus size={16} />}
                  title={t('usersView.inviteModal.createNewOrg')}
                  description={t('usersView.inviteModal.createOrgDesc')}
                  color="#56a09a"
                  onClick={() => setOrgMode('create')}
                />
              </div>
            ) : orgMode === 'select' ? (
              <CustomSelect
                options={orgsWithoutAdmin}
                value={targetId}
                onChange={(val) => {
                  setTargetId(val);
                  if (val) setOrgError('');
                }}
                placeholder={t('usersView.inviteModal.orgPlaceholder')}
                empty={t('usersView.inviteModal.noOrgsAvailable')}
                searchPlaceholder={t('usersView.inviteModal.searchOrgs')}
              />
            ) : (
              <InlineCreator
                type="org"
                deferred
                onCreated={(_, name) => {
                  setTargetId('__new_org__');
                  setPendingOrgName(name);
                  setPendingNewOrg(true);
                  setOrgMode(null);
                }}
                onCancel={() => setOrgMode(null)}
              />
            )}

            {orgError && (
              <p className="text-[12.5px] text-red-500 mt-1.5">{orgError}</p>
            )}
          </div>
        )}

        {/* Team selector (org_admin → team_admin) */}
        {showTeamSelectorForAdmin && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[13.5px] font-medium text-gray-700">
                {t('usersView.inviteModal.teamLabel')}{' '}
                <span className="text-gray-400 text-[12px] font-normal">
                  {t('usersView.inviteModal.optional')}
                </span>
              </label>
              {(teamMode !== null || pendingNewTeam) && (
                <button
                  type="button"
                  onClick={() => {
                    setTeamMode(null);
                    setTargetId('');
                    setPendingNewTeam(false);
                    setPendingTeamName('');
                    setTeamError('');
                  }}
                  className="text-[12.5px] text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {t('editTeamSidebar.cancelChange')}
                </button>
              )}
            </div>

            {pendingNewTeam ? (
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg">
                <span className="text-[14px] text-gray-900">
                  {pendingTeamName}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#5ca69e] font-semibold uppercase tracking-wide">
                    {t('usersView.inviteModal.newTeam')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetId('');
                      setPendingTeamName('');
                      setPendingNewTeam(false);
                      setTeamMode(null);
                    }}
                    className="text-gray-400 hover:text-gray-600 transition-colors text-lg leading-none"
                  >
                    ×
                  </button>
                </div>
              </div>
            ) : teamMode === null ? (
              <div className="flex gap-2">
                <ActionCard
                  icon={<Users size={16} />}
                  title={t('usersView.inviteModal.teamLabel')}
                  description={t('usersView.inviteModal.selectTeamDesc')}
                  color="#5ca69e"
                  onClick={() => setTeamMode('select')}
                />
                <ActionCard
                  icon={<Plus size={16} />}
                  title={t('usersView.inviteModal.createNewTeam')}
                  description={t('usersView.inviteModal.createTeamDesc')}
                  color="#5ca69e"
                  onClick={() => setTeamMode('create')}
                />
              </div>
            ) : teamMode === 'select' ? (
              <CustomSelect
                options={teamsForInvite}
                value={targetId}
                onChange={setTargetId}
                placeholder={t('usersView.inviteModal.teamPlaceholder')}
                empty={t('usersView.inviteModal.noTeamsAvailable')}
                searchPlaceholder={t('usersView.inviteModal.searchTeams')}
              />
            ) : (
              <InlineCreator
                type="team"
                deferred
                existingTeamNames={existingTeamNames}
                onCreated={(_, name) => {
                  const orgName = (teamsRaw as any)?.organization_name ?? '';
                  setPendingTeamName(name);
                  setPendingTeamOrg(orgName);
                  setTargetId('__new_team__');
                  setPendingNewTeam(true);
                  setTeamMode(null);
                }}
                onCancel={() => setTeamMode(null)}
              />
            )}

            {teamError && (
              <p className="text-[12.5px] text-red-500 mt-1.5">{teamError}</p>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
}

function FiltersModal({
  onClose,
  onApply,
  initialActive,
  initialInactive,
  initialOrg,
  initialTeam,
  isSuperAdmin,
}: {
  onClose: () => void;
  onApply: (
    active: boolean,
    inactive: boolean,
    org: string,
    team: string
  ) => void;
  initialActive: boolean;
  initialInactive: boolean;
  initialOrg: string;
  initialTeam: string;
  isSuperAdmin: boolean;
}) {
  const { t } = useTranslation();
  const { visible, close } = useModalFade(onClose);
  const [activeChecked, setActiveChecked] = useState(initialActive);
  const [inactiveChecked, setInactiveChecked] = useState(initialInactive);
  const [orgFilter, setOrgFilter] = useState(initialOrg);
  const [teamFilter, setTeamFilter] = useState(initialTeam);

  const { data: orgsRaw } = useListOrganizationsQuery();
  const { data: teamsRaw } = useListTeamsQuery();

  const allOrgs = useMemo<SelectOption[]>(() => {
    const list = (orgsRaw as any)?.organizations ?? [];
    return list.map((o: any) => ({ value: o.name, label: o.name }));
  }, [orgsRaw]);

  const teamsForOrg = useMemo<SelectOption[]>(() => {
    const list = (teamsRaw as any)?.teams ?? [];
    return list
      .filter((t: any) => !orgFilter || t.path?.split('/')?.[1] === orgFilter)
      .map((t: any) => ({
        value: t.name,
        label: t.name,
        sublabel: t.path?.split('/')?.[1] ?? '',
      }));
  }, [teamsRaw, orgFilter]);

  return (
    <div
      className={`fixed inset-0 z-[10000] flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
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

        <div className="px-6 py-5 border-b border-gray-100 space-y-4">
          <div>
            <label className="block text-[13.5px] font-semibold text-gray-700 mb-2">
              {t('usersView.filters.organization')}
            </label>
            <CustomSelect
              options={allOrgs}
              value={orgFilter}
              onChange={(v) => {
                setOrgFilter(v);
                setTeamFilter('');
              }}
              placeholder={t('usersView.filters.allOrganizations')}
            />
          </div>
          {!isSuperAdmin && (
            <div>
              <label className="block text-[13.5px] font-semibold text-gray-700 mb-2">
                {t('usersView.filters.team')}
              </label>
              <CustomSelect
                options={teamsForOrg}
                value={teamFilter}
                onChange={setTeamFilter}
                placeholder={t('usersView.filters.allTeams')}
                disabled={teamsForOrg.length === 0}
              />
            </div>
          )}
        </div>

        <div className="px-6 py-4 flex items-center gap-3">
          <button
            onClick={() => {
              setActiveChecked(false);
              setInactiveChecked(false);
              setOrgFilter('');
              setTeamFilter('');
            }}
            className="flex-1 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            {t('usersView.filters.reset')}
          </button>
          <button
            onClick={() => {
              onApply(activeChecked, inactiveChecked, orgFilter, teamFilter);
              close();
            }}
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
      className={`fixed inset-0 z-[10000] flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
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
          </span>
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
  onSuccess,
}: {
  user: UserTarget;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const { visible, close } = useModalFade(onClose);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [disableUser] = useDisableUserMutation();

  const startAction = () => {
    setConfirming(true);
    setProgress(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setProgress(100));
    });
    timerRef.current = setTimeout(async () => {
      try {
        await disableUser(user.id).unwrap();
        onSuccess();
      } catch {}
      close();
    }, 3000);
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
      className={`fixed inset-0 z-[10000] flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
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

function EnableUserModal({
  user,
  onClose,
  onSuccess,
}: {
  user: UserTarget;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const { visible, close } = useModalFade(onClose);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [enableUser] = useEnableUserMutation();

  const handleConfirm = async () => {
    setIsSubmitting(true);
    try {
      await enableUser(user.id).unwrap();
      onSuccess();
    } catch {}
    close();
  };

  return (
    <div
      className={`fixed inset-0 z-[10000] flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={close}
      />
      <div
        className={`relative bg-white rounded-2xl shadow-xl w-full max-w-[440px] overflow-hidden transition-transform duration-200 ${visible ? 'translate-y-0' : 'translate-y-3'}`}
      >
        <div className="flex flex-col items-center px-8 pt-8 pb-7 text-center">
          <div className="w-14 h-14 rounded-full bg-[#eef5f4] border border-[#5ca69e]/30 flex items-center justify-center mb-4">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#5ca69e"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
              <path d="m16 11 2 2 4-4" />
            </svg>
          </div>
          <h2 className="text-[18px] font-semibold text-gray-900 mb-2">
            {t('usersView.enableModal.title')}
          </h2>
          <p className="text-[13.5px] text-gray-500 leading-relaxed mb-1">
            {t('usersView.enableModal.description', { name: user.name })}
          </p>
          <p className="text-[12.5px] text-gray-400 mt-1">{user.email}</p>
          <div className="flex gap-3 w-full mt-7">
            <button
              onClick={close}
              disabled={isSubmitting}
              className="flex-1 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              {t('usersView.enableModal.cancel')}
            </button>
            <button
              onClick={handleConfirm}
              disabled={isSubmitting}
              className="flex-1 py-2.5 rounded-lg bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[14px] font-medium transition-colors shadow-sm disabled:opacity-50"
            >
              {t('usersView.enableModal.confirm')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DeleteUserModal({
  user,
  onClose,
  onSuccess,
}: {
  user: UserTarget;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const { visible, close } = useModalFade(onClose);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [deleteUserPermanently] = useDeleteUserPermanentlyMutation();

  const startAction = () => {
    setConfirming(true);
    setProgress(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setProgress(100));
    });
    timerRef.current = setTimeout(async () => {
      try {
        await deleteUserPermanently(user.id).unwrap();
        onSuccess();
      } catch {}
      close();
    }, 3000);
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
      className={`fixed inset-0 z-[10000] flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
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

// super_admin sees org_admins  → Organization column
// org_admin   sees team_admins → Team column
// team_admin  sees std users   → neither (all in the admin's own team)
const CONTEXT_COLUMN: Record<string, 'organization' | 'team' | null> = {
  super_admin: 'organization',
  organization_admin: 'team',
  team_admin: null,
};

type AccountUser = {
  id: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  email: string;
  enabled: boolean;
  realm_role?: string[];
  organization?: { id: string | null; name: string } | null;
  team?: { id: string | null; name: string } | null;
};

function buildUserColumns(
  t: (k: string, o?: any) => string,
  currentUserRole: string,
  onTarget: {
    enable: (u: AccountUser) => void;
    disable: (u: AccountUser) => void;
    del: (u: AccountUser) => void;
  }
): Column<AccountUser>[] {
  const context = CONTEXT_COLUMN[currentUserRole] ?? null;

  const columns: Column<AccountUser>[] = [
    {
      key: 'profile',
      header: t('usersView.table.Profile'),
      widthClass: 'w-[24%]',
      mobilePrimary: true,
      render: (user) => {
        const fullName =
          `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
        return (
          <div className="flex items-center gap-3 min-w-0">
            <Avatar initial={user.firstName?.[0] ?? 'U'} />
            <div className="flex flex-col min-w-0">
              <TruncatedText
                text={fullName}
                className="text-[14px] font-medium text-gray-900 leading-tight"
              />
              <TruncatedText
                text={`@${user.username ?? ''}`}
                className="text-[13px] text-gray-400 mt-0.5"
              />
            </div>
          </div>
        );
      },
    },
    {
      key: 'email',
      header: t('usersView.table.email'),
      widthClass: 'w-[20%]',
      render: (user) => (
        <TruncatedText
          text={user.email}
          className="text-[14px] text-gray-500"
        />
      ),
    },
    {
      key: 'status',
      header: t('usersView.table.status'),
      widthClass: 'w-[11%]',
      render: (user) => <StatusBadge enabled={user.enabled} />,
    },
    {
      key: 'role',
      header: t('usersView.table.userRole'),
      widthClass: 'w-[20%]',
      render: (user) => {
        const role = user.realm_role?.[0] ?? '';
        return (
          <RoleBadge
            role={role}
            label={
              role
                ? t(`roleLabels.${role}`, { defaultValue: role })
                : t('roleLabels.unknown')
            }
          />
        );
      },
    },
  ];

  if (context === 'organization') {
    columns.push({
      key: 'organization',
      header: t('usersView.table.organization'),
      widthClass: 'w-[15%]',
      render: (user) =>
        user.organization ? (
          <span className="flex items-center gap-1.5 text-[13.5px] text-gray-600 min-w-0">
            <Building2 size={13} className="text-gray-400 flex-shrink-0" />
            <TruncatedText text={user.organization.name} />
          </span>
        ) : (
          <span className="text-gray-300 text-[13px]">—</span>
        ),
    });
  } else if (context === 'team') {
    columns.push({
      key: 'team',
      header: t('usersView.table.team'),
      widthClass: 'w-[15%]',
      render: (user) =>
        user.team ? (
          <span className="flex items-center gap-1.5 text-[13.5px] text-gray-600 min-w-0">
            <Users size={13} className="text-gray-400 flex-shrink-0" />
            <TruncatedText text={user.team.name} />
          </span>
        ) : (
          <span className="text-gray-300 text-[13px]">—</span>
        ),
    });
  }

  columns.push({
    key: 'actions',
    header: t('usersView.table.actions'),
    widthClass: 'w-[10%]',
    mobilePrimary: true,
    mobileHideLabel: true,
    render: (user) => (
      <RowActions
        isEnabled={user.enabled}
        enableLabel={t('usersView.actions.enable')}
        disableLabel={t('usersView.actions.disable')}
        deleteLabel={t('usersView.actions.delete')}
        isSuperAdmin={user.realm_role?.includes('super_admin') ?? false}
        onEnable={() => onTarget.enable(user)}
        onDisable={() => onTarget.disable(user)}
        onDelete={() => onTarget.del(user)}
      />
    ),
  });

  return columns;
}

type InvitationRow = {
  id: string;
  invited_email: string;
  invited_role: string;
  created_at: string;
  expires_at: string;
  status: string;
};

const INV_STATUS_CLASS: Record<string, string> = {
  pending: 'bg-yellow-50 text-yellow-600 border-yellow-200',
  accepted: 'bg-emerald-50 text-emerald-600 border-emerald-200',
  cancelled: 'bg-red-50 text-red-500 border-red-200',
};

function buildInvitationColumns(
  t: (k: string, o?: any) => string,
  onAction: {
    resend: (id: string) => void;
    cancel: (id: string) => void;
  }
): Column<InvitationRow>[] {
  const MailIcon = (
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
  );

  return [
    {
      key: 'email',
      header: t('usersView.invitations.email'),
      widthClass: 'w-[26%]',
      mobilePrimary: true,
      render: (inv) => (
        <div className="flex items-center gap-2 min-w-0">
          {MailIcon}
          <TruncatedText
            text={inv.invited_email}
            className="text-[14px] text-gray-700"
          />
        </div>
      ),
    },
    {
      key: 'role',
      header: t('usersView.invitations.role'),
      widthClass: 'w-[24%]',
      render: (inv) => (
        <RoleBadge
          role={inv.invited_role}
          label={t(`roleLabels.${inv.invited_role}`, {
            defaultValue: inv.invited_role,
          })}
        />
      ),
    },
    {
      key: 'sentDate',
      header: t('usersView.invitations.sentDate'),
      widthClass: 'w-[13%]',
      render: (inv) => (
        <span className="text-[13.5px] text-gray-500">
          {new Date(inv.created_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'expires',
      header: t('usersView.invitations.expires'),
      widthClass: 'w-[13%]',
      render: (inv) => (
        <span className="text-[13.5px] text-gray-500">
          {new Date(inv.expires_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('usersView.table.status'),
      widthClass: 'w-[14%]',
      render: (inv) => (
        <span
          className={`inline-flex items-center px-2.5 py-1 rounded-md text-[12.5px] font-semibold border ${
            INV_STATUS_CLASS[inv.status] ??
            'bg-gray-100 text-gray-500 border-gray-200'
          }`}
        >
          {t(`usersView.invitations.status.${inv.status}`)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('usersView.table.actions'),
      widthClass: 'w-[10%]',
      mobilePrimary: true,
      mobileHideLabel: true,
      render: (inv) => {
        const isPending = inv.status === 'pending';
        const resendLabel = t('usersView.invitations.resend');
        const cancelLabel = t('usersView.invitations.cancel');

        return (
          <div className="flex items-center gap-2">
            <button
              disabled={!isPending}
              onClick={() => onAction.resend(inv.id)}
              title={resendLabel}
              aria-label={resendLabel}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                isPending
                  ? 'text-[#5ca69e] hover:bg-[#eef5f4] hover:text-[#4f928a]'
                  : 'text-gray-300 cursor-not-allowed'
              }`}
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
            </button>

            <button
              onClick={() => onAction.cancel(inv.id)}
              title={cancelLabel}
              aria-label={cancelLabel}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#ef4444] hover:bg-red-50 hover:text-[#dc2626] transition-colors"
            >
              <TrashIcon />
            </button>
          </div>
        );
      },
    },
  ];
}

export default function AccountsPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'allUsers' | 'pendingInvitations'>(
    'allUsers'
  );
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showFiltersModal, setShowFiltersModal] = useState(false);
  const [invitedEmail, setInvitedEmail] = useState('');
  const [disableTarget, setDisableTarget] = useState<UserTarget | null>(null);
  const [enableTarget, setEnableTarget] = useState<UserTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserTarget | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterActive, setFilterActive] = useState(false);
  const [filterInactive, setFilterInactive] = useState(false);
  const [filterOrg, setFilterOrg] = useState('');
  const [filterTeam, setFilterTeam] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [invCurrentPage, setInvCurrentPage] = useState(1);

  const debouncedSearch = useDebounce(searchQuery, 300);

  const { data, isLoading, isFetching, refetch } = useListAccountsQuery({
    ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
    ...(filterOrg ? { org: filterOrg } : {}),
    ...(filterTeam ? { team: filterTeam } : {}),
  });

  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const currentUserRole = roleData?.user_data?.role ?? '';
  const isSuperAdmin = currentUserRole === 'super_admin';
  const allowedRoles = ROLE_INVITE_PERMISSIONS[currentUserRole] ?? [];
  const hasContextColumn = CONTEXT_COLUMN[currentUserRole] !== null;

  const { data: invitationsData, isLoading: invitationsLoading } =
    useListInvitationsQuery();
  const [cancelInvitation] = useCancelInvitationMutation();
  const [resendInvitation] = useResendInvitationMutation();
  const pendingInvitations = invitationsData?.invitations ?? [];
  const totalInvPages = Math.ceil(pendingInvitations.length / INV_PAGE_SIZE);
  const pagedInvitations = pendingInvitations.slice(
    (invCurrentPage - 1) * INV_PAGE_SIZE,
    invCurrentPage * INV_PAGE_SIZE
  );

  const filteredUsers = useMemo(() => {
    let all = data?.users ?? [];
    if (isSuperAdmin) {
      all = all.filter((u) =>
        u.realm_role?.some((r: string) =>
          ['super_admin', 'organization_admin'].includes(r)
        )
      );
    }
    if (filterActive && !filterInactive) return all.filter((u) => u.enabled);
    if (filterInactive && !filterActive) return all.filter((u) => !u.enabled);
    return all;
  }, [data?.users, filterActive, filterInactive, isSuperAdmin]);

  const totalUsers = filteredUsers.length;
  const totalPages = Math.ceil(totalUsers / PAGE_SIZE);
  const pagedUsers = filteredUsers.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, filterActive, filterInactive, filterOrg, filterTeam]);

  useEffect(() => {
    setInvCurrentPage(1);
  }, [activeTab]);

  const handleApplyFilters = (
    active: boolean,
    inactive: boolean,
    org: string,
    team: string
  ) => {
    setFilterActive(active);
    setFilterInactive(inactive);
    setFilterOrg(org);
    setFilterTeam(team);
  };

  const pageButtons = useMemo(() => {
    if (totalPages <= 7)
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages: (number | '...')[] = [1];
    if (currentPage > 3) pages.push('...');
    for (
      let p = Math.max(2, currentPage - 1);
      p <= Math.min(totalPages - 1, currentPage + 1);
      p++
    ) {
      pages.push(p);
    }
    if (currentPage < totalPages - 2) pages.push('...');
    pages.push(totalPages);
    return pages;
  }, [totalPages, currentPage]);

  const userColumns = useMemo(
    () =>
      buildUserColumns(t, currentUserRole, {
        enable: (u) =>
          setEnableTarget({
            id: u.id,
            name: `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim(),
            email: u.email,
          }),
        disable: (u) =>
          setDisableTarget({
            id: u.id,
            name: `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim(),
            email: u.email,
          }),
        del: (u) =>
          setDeleteTarget({
            id: u.id,
            name: `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim(),
            email: u.email,
          }),
      }),
    [t, currentUserRole]
  );

  const invitationColumns = useMemo(
    () =>
      buildInvitationColumns(t, {
        resend: (id) => resendInvitation(id),
        cancel: (id) => cancelInvitation(id),
      }),
    [t, resendInvitation, cancelInvitation]
  );

  const canAccessAccounts = [
    'super_admin',
    'organization_admin',
    'team_admin',
  ].includes(currentUserRole);

  if (roleData && !canAccessAccounts) {
    return (
      <Layout>
        <Unauthorized />
      </Layout>
    );
  }

  if (isLoading) {
    return (
      <Layout>
        <TopBar />
        <AccountsPageSkeleton activeTab={activeTab} />
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar />
      {showInviteModal && (
        <InviteUserModal
          onClose={() => setShowInviteModal(false)}
          onSuccess={(email) => {
            setInvitedEmail(email);
            setShowInviteModal(false);
          }}
          allowedRoles={allowedRoles}
          currentUserRole={currentUserRole}
        />
      )}
      {showFiltersModal && (
        <FiltersModal
          onClose={() => setShowFiltersModal(false)}
          onApply={handleApplyFilters}
          initialActive={filterActive}
          initialInactive={filterInactive}
          initialOrg={filterOrg}
          initialTeam={filterTeam}
          isSuperAdmin={isSuperAdmin}
        />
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
          onSuccess={() => {
            refetch();
            setDisableTarget(null);
          }}
        />
      )}
      {enableTarget && (
        <EnableUserModal
          user={enableTarget}
          onClose={() => setEnableTarget(null)}
          onSuccess={() => {
            refetch();
            setEnableTarget(null);
          }}
        />
      )}
      {deleteTarget && (
        <DeleteUserModal
          user={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onSuccess={() => {
            refetch();
            setDeleteTarget(null);
            if (pagedUsers.length === 1 && currentPage > 1) {
              setCurrentPage((p) => p - 1);
            }
          }}
        />
      )}

      <div className="max-w-[1200px] mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <div className="relative w-full sm:flex-1 sm:max-w-[700px]">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
              {isFetching ? (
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
                  className="animate-spin text-[#5ca69e]"
                >
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </svg>
              ) : (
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
              )}
            </div>
            <input
              type="text"
              placeholder={t('usersView.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              className="block w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 transition-shadow shadow-sm"
            />
            {isFetching && (
              <p className="absolute left-0 -bottom-5 text-[12px] text-[#5ca69e]">
                {t('usersView.searching')}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 mt-2 sm:mt-0">
            <button
              onClick={() => setShowInviteModal(true)}
              className="flex-1 sm:flex-none bg-[#5ca69e] hover:bg-[#4f928a] text-white px-4 py-2.5 rounded-lg text-[14px] font-medium transition-colors shadow-sm whitespace-nowrap"
            >
              {t('usersView.newUserButton')}
            </button>
            <button
              onClick={() => setShowFiltersModal(true)}
              className={`flex-1 sm:flex-none border hover:bg-gray-50 px-4 py-2.5 rounded-lg text-[14px] font-medium flex items-center justify-center gap-2 transition-colors shadow-sm ${filterActive || filterInactive ? 'bg-[#eef5f4] border-[#5ca69e] text-[#5ca69e]' : 'bg-white border-gray-200 text-gray-700'}`}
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
              {(filterActive || filterInactive) && (
                <span className="w-2 h-2 rounded-full bg-[#5ca69e] flex-shrink-0" />
              )}
            </button>
          </div>
        </div>

        <div className="flex gap-5 sm:gap-8 border-b border-gray-200 mb-6 overflow-x-auto scrollbar-none">
          {(
            [
              { key: 'allUsers', count: totalUsers },
              {
                key: 'pendingInvitations',
                count: pendingInvitations.filter(
                  (inv) => inv.status === 'pending'
                ).length,
              },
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
              <EntityTable
                bare
                columns={invitationColumns}
                rows={pagedInvitations as InvitationRow[]}
                rowKey={(inv) => inv.id}
                isLoading={invitationsLoading}
                loadingState={<PendingInvitationsSkeleton />}
                minWidthClass="min-w-[900px]"
                emptyState={
                  <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="40"
                      height="40"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="mb-3"
                    >
                      <rect width="20" height="16" x="2" y="4" rx="2" />
                      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                    </svg>
                    <p className="text-[14px]">
                      {t('usersView.invitations.noInvitations')}
                    </p>
                  </div>
                }
              />

              {pendingInvitations.length > 0 && (
                <div className="border-t border-gray-100 px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white">
                  <div className="text-[13px] sm:text-[14px] text-gray-500 order-2 sm:order-1">
                    {t('usersView.pagination', {
                      from: (invCurrentPage - 1) * INV_PAGE_SIZE + 1,
                      to: Math.min(
                        invCurrentPage * INV_PAGE_SIZE,
                        pendingInvitations.length
                      ),
                      total: pendingInvitations.length,
                    })}
                  </div>
                  {totalInvPages > 1 && (
                    <div className="flex items-center gap-2 order-1 sm:order-2">
                      <button
                        onClick={() =>
                          setInvCurrentPage((p) => Math.max(1, p - 1))
                        }
                        disabled={invCurrentPage === 1}
                        className="w-[34px] h-[34px] flex items-center justify-center rounded-lg border border-gray-200 text-gray-400 hover:bg-gray-50 transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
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
                          <path d="m15 18-6-6 6-6" />
                        </svg>
                      </button>
                      {Array.from(
                        { length: totalInvPages },
                        (_, i) => i + 1
                      ).map((p) => (
                        <button
                          key={p}
                          onClick={() => setInvCurrentPage(p)}
                          className={`w-[34px] h-[34px] flex items-center justify-center rounded-lg text-[14px] font-medium transition-colors ${p === invCurrentPage ? 'bg-[#5ca69e] text-white shadow-sm' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          {p}
                        </button>
                      ))}
                      <button
                        onClick={() =>
                          setInvCurrentPage((p) =>
                            Math.min(totalInvPages, p + 1)
                          )
                        }
                        disabled={invCurrentPage === totalInvPages}
                        className="w-[34px] h-[34px] flex items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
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
                          <path d="m9 18 6-6-6-6" />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {activeTab === 'allUsers' && (
            <>
              <EntityTable
                bare
                columns={userColumns}
                rows={pagedUsers as AccountUser[]}
                rowKey={(u) => u.id}
                isLoading={isFetching}
                loadingState={<AllUsersSkeleton />}
                minWidthClass={
                  hasContextColumn ? 'min-w-[980px]' : 'min-w-[820px]'
                }
                emptyState={
                  <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="40"
                      height="40"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="mb-3"
                    >
                      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    <p className="text-[14px]">
                      {searchQuery
                        ? t('usersView.noResults', { query: searchQuery })
                        : t('usersView.noUsers')}
                    </p>
                  </div>
                }
              />

              <div className="border-t border-gray-100 px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white">
                <div className="text-[13px] sm:text-[14px] text-gray-500 order-2 sm:order-1">
                  {totalUsers > 0
                    ? t('usersView.pagination', {
                        from: (currentPage - 1) * PAGE_SIZE + 1,
                        to: Math.min(currentPage * PAGE_SIZE, totalUsers),
                        total: totalUsers,
                      })
                    : null}
                </div>
                {totalPages > 1 && (
                  <div className="flex items-center gap-2 order-1 sm:order-2">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="w-[34px] h-[34px] flex items-center justify-center rounded-lg border border-gray-200 text-gray-400 hover:bg-gray-50 transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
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
                        <path d="m15 18-6-6 6-6" />
                      </svg>
                    </button>
                    {pageButtons.map((p, i) =>
                      p === '...' ? (
                        <span
                          key={`ellipsis-${i}`}
                          className="w-[34px] h-[34px] flex items-center justify-center text-gray-400 text-[14px]"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={p}
                          onClick={() => setCurrentPage(p)}
                          className={`w-[34px] h-[34px] flex items-center justify-center rounded-lg text-[14px] font-medium transition-colors ${p === currentPage ? 'bg-[#5ca69e] text-white shadow-sm' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          {p}
                        </button>
                      )
                    )}
                    <button
                      onClick={() =>
                        setCurrentPage((p) => Math.min(totalPages, p + 1))
                      }
                      disabled={currentPage === totalPages}
                      className="w-[34px] h-[34px] flex items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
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
                        <path d="m9 18 6-6-6-6" />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Layout>
  );
}
