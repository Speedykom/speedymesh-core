import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Building2, Users, ChevronDown, User, Mail } from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { Unauthorized } from '@/common/components/ui/Unauth';
import PageHeading from '@/common/components/ui/PageHeading';
import {
  useListAccountsQuery,
  useGetRealmRoleOfUserQuery,
  useListInvitationsQuery,
  useListOrganizationsQuery,
  useListTeamsQuery,
  useSendInvitationMutation,
  useCreateOrganizationMutation,
  useCreateTeamMutation,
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

const ROLE_INVITE_PERMISSIONS: Record<string, string[]> = {
  super_admin: ['organization_admin'],
  organization_admin: ['team_admin'],
  team_admin: ['standard_user'],
};

const ROLE_SCOPE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(ROLE_INVITE_PERMISSIONS).map(([role, targets]) => [
    role,
    targets[0],
  ])
);

type UserTarget = { id: string; name: string; email: string };

type SelectOption = {
  value: string;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
};

function CustomSelect({
  options,
  value,
  onChange,
  placeholder,
  disabled,
  empty,
}: {
  options: SelectOption[];
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  disabled?: boolean;
  empty?: string;
}) {
  const [open, setOpen] = useState(false);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        ref.current &&
        !ref.current.contains(e.target as Node) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleToggle = useCallback(() => {
    if (disabled) return;
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const dropdownHeight = 210;
      const openUpward =
        spaceBelow < dropdownHeight && rect.top > dropdownHeight;
      setDropdownStyle({
        position: 'fixed',
        left: rect.left,
        width: rect.width,
        zIndex: 10001,
        ...(openUpward
          ? { bottom: window.innerHeight - rect.top + 4 }
          : { top: rect.bottom + 4 }),
      });
    }
    setOpen((v) => !v);
  }, [disabled, open]);

  const selected = options.find((o) => o.value === value);

  const dropdown = open ? (
    <div
      ref={dropdownRef}
      style={dropdownStyle}
      className="bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto"
    >
      {options.length === 0 ? (
        <div className="px-4 py-3 text-[13.5px] text-gray-400 text-center">
          {empty}
        </div>
      ) : (
        options.map((opt) => (
          <div
            key={opt.value}
            onClick={() => {
              onChange(opt.value);
              setOpen(false);
            }}
            className={`px-4 py-2.5 cursor-pointer transition-colors ${
              opt.value === value
                ? 'bg-[#eef5f4] text-[#5ca69e] font-medium'
                : 'text-gray-700 hover:bg-[#f5fafa]'
            }`}
          >
            <div className="flex items-center gap-2 text-[14px]">
              {opt.icon && (
                <span
                  className={`flex-shrink-0 ${opt.value === value ? 'text-[#5ca69e]' : 'text-gray-400'}`}
                >
                  {opt.icon}
                </span>
              )}
              {opt.label}
            </div>
            {opt.sublabel && (
              <div className="text-[12px] text-gray-400 mt-0.5 pl-5">
                {opt.sublabel}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  ) : null;

  return (
    <div ref={ref} className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={handleToggle}
        className={`flex w-full items-center justify-between px-3.5 py-2.5 bg-white border rounded-lg text-[14px] text-left outline-none shadow-sm transition-all ${
          disabled
            ? 'opacity-50 cursor-not-allowed border-gray-200'
            : 'cursor-pointer'
        } ${
          open
            ? 'border-[#5ca69e] ring-1 ring-[#5ca69e]'
            : 'border-gray-200 hover:border-[#5ca69e]'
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
          className={`text-gray-400 flex-shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {typeof window !== 'undefined' && dropdown
        ? createPortal(dropdown, document.body)
        : null}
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
  username,
  onEnable,
  onDisable,
  onDelete,
}: {
  isEnabled: boolean;
  enableLabel: string;
  disableLabel: string;
  deleteLabel: string;
  isSuperAdmin: boolean;
  username?: string;
  onEnable: () => void;
  onDisable: () => void;
  onDelete: () => void;
}) => (
  <div className="flex items-center gap-2">
    <button
      onClick={isEnabled ? onDisable : onEnable}
      disabled={isSuperAdmin}
      data-testid={`um-toggle-${username ?? ''}`}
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
      data-testid={`um-delete-${username ?? ''}`}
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
  const role = allowedRoles[0] ?? '';
  const [targetId, setTargetId] = useState('');
  const [message, setMessage] = useState('');
  const [lang, setLang] = useState<'EN' | 'FR'>('EN');
  const [apiError, setApiError] = useState('');
  const [orgError, setOrgError] = useState('');
  const [showNewOrgForm, setShowNewOrgForm] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');
  const [isCreatingOrg, setIsCreatingOrg] = useState(false);
  const [showNewTeamForm, setShowNewTeamForm] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [pendingTeamName, setPendingTeamName] = useState('');
  const [pendingTeamOrg, setPendingTeamOrg] = useState('');
  const [isCreatingTeam, setIsCreatingTeam] = useState(false);
  const [teamError, setTeamError] = useState('');
  const [pendingOrgName, setPendingOrgName] = useState('');
  const { visible, close, closeWith } = useModalFade(onClose);
  const [sendInvitation, { isLoading }] = useSendInvitationMutation();
  const [createOrganization] = useCreateOrganizationMutation();
  const [createTeam] = useCreateTeamMutation();

  const { data: orgsRaw } = useListOrganizationsQuery();
  const { data: teamsRaw } = useListTeamsQuery();
  const { data: currentUserTeamsRaw } = useGetCurrentUserTeamsQuery();

  // orgs without any admin — used by super_admin inviting org_admin
  // also temporarily injects a newly created org (by targetId + pendingOrgName) while
  // RTK Query hasn't refetched yet, preventing a blank dropdown after org creation succeeds
  // but invitation fails
  const orgsWithoutAdmin = useMemo<SelectOption[]>(() => {
    const all = (orgsRaw as any)?.organizations ?? [];
    const list = all
      .filter((o: any) => !o.organization_admin)
      .map((o: any) => ({ value: o.id, label: o.name }));
    if (
      targetId &&
      targetId !== '__new_org__' &&
      pendingOrgName &&
      !list.some((o: any) => o.value === targetId)
    ) {
      list.push({ value: targetId, label: pendingOrgName });
    }
    return list;
  }, [orgsRaw, targetId, pendingOrgName]);

  const orgNameTaken = useMemo(() => {
    const trimmed = newOrgName.trim().toLowerCase();
    if (!trimmed) return false;
    const all = (orgsRaw as any)?.organizations ?? [];
    return all.some((o: any) => o.name?.toLowerCase() === trimmed);
  }, [newOrgName, orgsRaw]);

  // teams for the invite target — /teams/ is already scoped to the current user's org
  const teamsForInvite = useMemo<SelectOption[]>(() => {
    const all = (teamsRaw as any)?.teams ?? [];
    return all
      .filter((t: any) => !t.attributes?.team_admin?.length)
      .map((t: any) => ({
        value: t.id,
        label: t.name,
        sublabel: t.path?.split('/')?.[1] ?? '',
      }));
  }, [teamsRaw]);

  const teamNameTaken = useMemo(() => {
    const trimmed = newTeamName.trim().toLowerCase();
    if (!trimmed) return false;
    const all = (teamsRaw as any)?.teams ?? [];
    return all.some((t: any) => t.name?.toLowerCase() === trimmed);
  }, [newTeamName, teamsRaw]);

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

  const handleCreateOrg = () => {
    if (orgNameTaken) return;
    setPendingOrgName(newOrgName.trim());
    setTargetId('__new_org__');
    setNewOrgName('');
    setShowNewOrgForm(false);
  };

  const handleCreateTeam = () => {
    if (teamNameTaken || newTeamName.trim().length < 3) return;
    const orgName = (teamsRaw as any)?.organization_name ?? '';
    setPendingTeamName(newTeamName.trim());
    setPendingTeamOrg(orgName);
    setTargetId('__new_team__');
    setNewTeamName('');
    setShowNewTeamForm(false);
  };

  const handleSend = async () => {
    if (!email || !role) return;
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
        setTargetId(result.id);
      } catch (err: any) {
        const isDuplicate =
          err?.status === 409 ||
          err?.data?.error?.toLowerCase().includes('already exists');
        if (isDuplicate) {
          setPendingOrgName('');
          setTargetId('');
          setNewOrgName(pendingOrgName);
          setShowNewOrgForm(true);
          setIsCreatingOrg(false);
          return;
        }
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
      } = {
        email,
        role,
        lang,
      };
      if (
        resolvedTargetId &&
        resolvedTargetId !== '__new_team__' &&
        resolvedTargetId !== '__new_org__'
      )
        payload.target_id = resolvedTargetId;
      if (message.trim()) payload.message = message.trim();
      await sendInvitation(payload).unwrap();
      closeWith(() => onSuccess(email));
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
    <div
      className={`fixed inset-0 z-[10000] flex items-center justify-center px-4 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      <div
        className="absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={close}
      />
      <div
        className={`relative bg-white rounded-2xl shadow-xl w-full max-w-[500px] max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden transition-transform duration-200 ${visible ? 'translate-y-0' : 'translate-y-3'}`}
      >
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-gray-100 flex-shrink-0">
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

        {/* Body */}
        <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1 min-h-0">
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
                }}
                className="block w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow"
              />
            </div>
            {apiError && (
              <p className="text-[12.5px] text-red-500 mt-1.5">{apiError}</p>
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
              <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
                {t('usersView.inviteModal.orgLabel')}{' '}
                <span className="text-red-500">*</span>
              </label>

              {/* State 1: org name staged — show chip */}
              {targetId === '__new_org__' ? (
                <div className="flex items-center justify-between px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg">
                  <span className="text-[14px] text-gray-900">
                    {pendingOrgName}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[#5ca69e] font-semibold uppercase tracking-wide">
                      {t('usersView.inviteModal.newOrg')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingOrgName('');
                        setTargetId('');
                      }}
                      className="text-gray-400 hover:text-gray-600 transition-colors text-lg leading-none"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ) : showNewOrgForm ? (
                /* State 2: creating new org — show only the input form */
                <div className="rounded-xl border border-[#5ca69e]/30 overflow-hidden">
                  <div className="flex items-center gap-2 px-4 py-2.5 bg-[#5ca69e]/8 border-b border-[#5ca69e]/20">
                    <Building2 size={13} className="text-[#5ca69e]" />
                    <span className="text-[12px] font-semibold text-[#5ca69e] uppercase tracking-wide">
                      {t('usersView.inviteModal.createNewOrg')}
                    </span>
                  </div>
                  <div className="px-4 py-3 bg-gray-50/60">
                    <input
                      type="text"
                      placeholder={t('addOrgSidebar.orgNamePlaceholder')}
                      value={newOrgName}
                      onChange={(e) => setNewOrgName(e.target.value)}
                      className={`block w-full px-3.5 py-2.5 bg-white border rounded-lg text-[14px] text-gray-900 outline-none placeholder-gray-400 shadow-sm transition-all ${
                        orgNameTaken
                          ? 'border-red-400 ring-1 ring-red-300'
                          : newOrgName.trim().length >= 3
                            ? 'border-green-400 ring-1 ring-green-300'
                            : 'border-gray-200 focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e]'
                      }`}
                      autoFocus
                    />
                    {newOrgName.trim().length > 0 && (
                      <p
                        className={`text-[12px] mt-1.5 flex items-center gap-1.5 ${orgNameTaken ? 'text-red-500' : newOrgName.trim().length >= 3 ? 'text-green-600' : 'text-amber-500'}`}
                      >
                        <span
                          className={`inline-block w-1.5 h-1.5 rounded-full flex-shrink-0 ${orgNameTaken ? 'bg-red-500' : newOrgName.trim().length >= 3 ? 'bg-green-500' : 'bg-amber-400'}`}
                        />
                        {orgNameTaken
                          ? t('usersView.inviteModal.errorOrgExists')
                          : newOrgName.trim().length < 3
                            ? t('addOrgSidebar.orgNameMinLength')
                            : t('usersView.inviteModal.orgNameAvailable')}
                      </p>
                    )}
                    <div className="flex gap-2 mt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setShowNewOrgForm(false);
                          setNewOrgName('');
                        }}
                        className="flex-1 py-2 rounded-lg border border-gray-200 text-[13px] font-medium text-gray-600 hover:bg-gray-100 transition-colors"
                      >
                        {t('usersView.inviteModal.cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={handleCreateOrg}
                        disabled={
                          !newOrgName.trim() ||
                          orgNameTaken ||
                          newOrgName.trim().length < 3
                        }
                        className="flex-[2] py-2 rounded-lg bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[13px] font-medium transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {t('addOrgSidebar.createBtn')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* State 3: default — show dropdown + create link */
                <>
                  <CustomSelect
                    options={orgsWithoutAdmin}
                    value={targetId}
                    onChange={(val) => {
                      setTargetId(val);
                      if (val) setOrgError('');
                    }}
                    placeholder={t('usersView.inviteModal.orgPlaceholder')}
                    empty={t('usersView.inviteModal.noOrgsAvailable')}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewOrgForm(true);
                      setTargetId('');
                    }}
                    className="mt-2.5 flex items-center gap-1.5 text-[13.5px] text-[#5ca69e] hover:text-[#4f928a] transition-colors font-medium"
                  >
                    <span className="text-[18px] leading-none font-light">
                      +
                    </span>
                    {t('usersView.inviteModal.createNewOrg')}
                  </button>
                </>
              )}

              {orgError && (
                <p className="text-[12.5px] text-red-500 mt-1.5">{orgError}</p>
              )}
            </div>
          )}

          {/* Team selector (org_admin → team_admin) */}
          {showTeamSelectorForAdmin && (
            <div>
              <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
                {t('usersView.inviteModal.teamLabel')}{' '}
                <span className="text-gray-400 text-[12px] font-normal">
                  {t('usersView.inviteModal.optional')}
                </span>
              </label>

              {/* State 1: team name staged — show chip */}
              {targetId === '__new_team__' ? (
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
                        setPendingTeamName('');
                        setPendingTeamOrg('');
                        setTargetId('');
                      }}
                      className="text-gray-400 hover:text-gray-600 transition-colors text-lg leading-none"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ) : showNewTeamForm ? (
                /* State 2: creating new team — show input form */
                <div className="rounded-xl border border-[#5ca69e]/30 overflow-hidden">
                  <div className="flex items-center gap-2 px-4 py-2.5 bg-[#5ca69e]/8 border-b border-[#5ca69e]/20">
                    <Users size={13} className="text-[#5ca69e]" />
                    <span className="text-[12px] font-semibold text-[#5ca69e] uppercase tracking-wide">
                      {t('usersView.inviteModal.createNewTeam')}
                    </span>
                  </div>
                  <div className="px-4 py-3 bg-gray-50/60">
                    <input
                      type="text"
                      placeholder={t(
                        'usersView.inviteModal.teamNamePlaceholder'
                      )}
                      value={newTeamName}
                      onChange={(e) => setNewTeamName(e.target.value)}
                      className={`block w-full px-3.5 py-2.5 bg-white border rounded-lg text-[14px] text-gray-900 outline-none placeholder-gray-400 shadow-sm transition-all ${
                        teamNameTaken
                          ? 'border-red-400 ring-1 ring-red-300'
                          : newTeamName.trim().length >= 3
                            ? 'border-green-400 ring-1 ring-green-300'
                            : 'border-gray-200 focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e]'
                      }`}
                      autoFocus
                    />
                    {newTeamName.trim().length > 0 && (
                      <p
                        className={`text-[12px] mt-1.5 flex items-center gap-1.5 ${teamNameTaken ? 'text-red-500' : newTeamName.trim().length >= 3 ? 'text-green-600' : 'text-amber-500'}`}
                      >
                        <span
                          className={`inline-block w-1.5 h-1.5 rounded-full flex-shrink-0 ${teamNameTaken ? 'bg-red-500' : newTeamName.trim().length >= 3 ? 'bg-green-500' : 'bg-amber-400'}`}
                        />
                        {teamNameTaken
                          ? t('usersView.inviteModal.errorTeamExists')
                          : newTeamName.trim().length < 3
                            ? t('addTeamSidebar.teamNameMinLength')
                            : t('usersView.inviteModal.teamNameAvailable')}
                      </p>
                    )}
                    <div className="flex gap-2 mt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setShowNewTeamForm(false);
                          setNewTeamName('');
                        }}
                        className="flex-1 py-2 rounded-lg border border-gray-200 text-[13px] font-medium text-gray-600 hover:bg-gray-100 transition-colors"
                      >
                        {t('usersView.inviteModal.cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={handleCreateTeam}
                        disabled={
                          !newTeamName.trim() ||
                          teamNameTaken ||
                          newTeamName.trim().length < 3
                        }
                        className="flex-[2] py-2 rounded-lg bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[13px] font-semibold transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {t('usersView.inviteModal.createTeamBtn')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* State 3: default — show dropdown + create link */
                <>
                  <CustomSelect
                    options={teamsForInvite}
                    value={targetId}
                    onChange={setTargetId}
                    placeholder={t('usersView.inviteModal.teamPlaceholder')}
                    empty={t('usersView.inviteModal.noTeamsAvailable')}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewTeamForm(true);
                      setTargetId('');
                    }}
                    className="mt-2.5 flex items-center gap-1.5 text-[13.5px] text-[#5ca69e] hover:text-[#4f928a] transition-colors font-medium"
                  >
                    <span className="text-[18px] leading-none font-light">
                      +
                    </span>
                    {t('usersView.inviteModal.createNewTeam')}
                  </button>
                </>
              )}

              {teamError && (
                <p className="text-[12.5px] text-red-500 mt-1.5">{teamError}</p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 pb-6 pt-4 border-t border-gray-100 flex items-center justify-end gap-3 flex-shrink-0">
          <button
            onClick={close}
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
              (showOrgSelector && !targetId && !showNewOrgForm)
            }
            className="px-5 py-2.5 rounded-lg bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[14px] font-medium transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading || isCreatingTeam || isCreatingOrg
              ? t('usersView.inviteModal.sending')
              : t('usersView.inviteModal.send')}
          </button>
        </div>
      </div>
    </div>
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
        username={user.username}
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
  expired: 'bg-gray-100 text-gray-500 border-gray-200',
  cancelled: 'bg-red-50 text-red-500 border-red-200',
};

function formatInvitationDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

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
      widthClass: 'w-[20%]',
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
      widthClass: 'w-[15%]',
      render: (inv) => (
        <span className="text-[13.5px] text-gray-500 whitespace-nowrap">
          {formatInvitationDate(inv.created_at)}
        </span>
      ),
    },
    {
      key: 'expires',
      header: t('usersView.invitations.expires'),
      widthClass: 'w-[15%]',
      render: (inv) => (
        <span className="text-[13.5px] text-gray-500 whitespace-nowrap">
          {formatInvitationDate(inv.expires_at)}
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

  const { data: roleData, isLoading: isRoleLoading } =
    useGetRealmRoleOfUserQuery();
  const currentUserRole = roleData?.user_data?.role ?? '';
  const isSuperAdmin = currentUserRole === 'super_admin';
  const allowedRoles = ROLE_INVITE_PERMISSIONS[currentUserRole] ?? [];
  const hasContextColumn = CONTEXT_COLUMN[currentUserRole] !== null;

  const { data, isLoading, isFetching, refetch } = useListAccountsQuery(
    {
      ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
      ...(ROLE_SCOPE_MAP[currentUserRole]
        ? { role: ROLE_SCOPE_MAP[currentUserRole] }
        : {}),
      ...(filterOrg ? { org: filterOrg } : {}),
      ...(filterTeam ? { team: filterTeam } : {}),
    },
    { skip: !currentUserRole }
  );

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
    if (filterActive && !filterInactive) return all.filter((u) => u.enabled);
    if (filterInactive && !filterActive) return all.filter((u) => !u.enabled);
    return all;
  }, [data?.users, filterActive, filterInactive]);

  const totalUsers = filteredUsers.length;
  const totalPages = Math.ceil(totalUsers / PAGE_SIZE);
  const pagedUsers = filteredUsers.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const isAllUsersAbsolutelyEmpty =
    activeTab === 'allUsers' &&
    !isFetching &&
    totalUsers === 0 &&
    !searchQuery &&
    !filterActive &&
    !filterInactive &&
    !filterOrg &&
    !filterTeam;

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

  if (isLoading || isRoleLoading) {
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
        <PageHeading
          title={t('menu.accounts')}
          subtitle={t('usersView.description')}
        />
        {!isAllUsersAbsolutelyEmpty && <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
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
              data-testid="um-user-search"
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
        </div>}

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

        {activeTab === 'pendingInvitations' ? (
          !invitationsLoading && pendingInvitations.length === 0 ? (
            <EmptyState
              icon={Mail}
              title={t('usersView.invitations.noInvitations')}
              description={t('usersView.invitations.noInvitationsDescription')}
              action={
                <button
                  onClick={() => setShowInviteModal(true)}
                  className="flex items-center gap-2 h-[46px] px-6 bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[14px] rounded-[10px] transition-colors"
                >
                  {t('usersView.newUserButton')}
                </button>
              }
            />
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
              <EntityTable
                bare
                columns={invitationColumns}
                rows={pagedInvitations as InvitationRow[]}
                rowKey={(inv) => inv.id}
                isLoading={invitationsLoading}
                loadingState={<PendingInvitationsSkeleton />}
                minWidthClass="min-w-[900px]"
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
            </div>
          )
        ) : (
          !isFetching && totalUsers === 0 ? (
            <EmptyState
              icon={User}
              title={
                searchQuery
                  ? t('usersView.noResults', { query: searchQuery })
                  : t('usersView.noUsers')
              }
              description={
                searchQuery
                  ? t('usersView.tryDifferentSearch')
                  : t('usersView.noUsersDescription')
              }
              action={
                isAllUsersAbsolutelyEmpty ? (
                  <button
                    onClick={() => setShowInviteModal(true)}
                    className="flex items-center gap-2 h-[46px] px-6 bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[14px] rounded-[10px] transition-colors"
                  >
                    {t('usersView.newUserButton')}
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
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
            </div>
          )
        )}
      </div>
    </Layout>
  );
}
