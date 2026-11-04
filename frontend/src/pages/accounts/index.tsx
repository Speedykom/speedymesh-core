import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { useRouter } from 'next/router';
import { useSelector, useDispatch } from 'react-redux';
import {
  selectTourModalRequest,
  selectTourFilterOpenRequest,
  selectTourTabRequest,
  stopTour,
} from '@/common/redux/TourSlice';
import {
  Building2,
  Users,
  Plus,
  Search,
  Mail,
  UserPlus,
  X as XIcon,
  CircleAlert,
} from 'lucide-react';
import Layout from '@/common/components/layout/Layout';
import { isModuleEnabled } from '@/common/utils/modules';
import { useTeamDataspaceUserControls } from '@/modules/dataspace/components/useTeamDataspaceUserControls';
import TopBar from '@/common/components/layout/TopBar';
import { useQueryParamState } from '@/common/hooks/use-query-param-state';
import { Unauthorized } from '@/common/components/ui/Unauth';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Tabs from '@/common/components/ui/Tabs';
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
import { Status } from '@/common/components/ui/Status';
import { SearchInput } from '@/common/components/ui/SearchInput';
import Pagination from '@/common/components/ui/Pagination';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { InlineCreator } from '@/common/components/SuperAdmin/shared/InlineCreator';
import { ActionCard } from '@/common/components/SuperAdmin/shared/ActionCard';
import { InviteAdminFields } from '@/common/components/SuperAdmin/shared/InviteAdminFields';
import Modal from '@/common/components/ui/Modal';
import { Avatar } from '@/common/components/ui/Avatar';
import {
  FilterPanel,
  type FilterSection,
} from '@/common/components/ui/FilterPanel';
import Dropdown, {
  type DropdownOption,
} from '@/common/components/ui/Dropdown/Dropdown';
import { EMAIL_RE } from '@/common/components/SuperAdmin/shared/types';
import PageHeading from '@/common/components/ui/PageHeading';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Button from '@/common/components/ui/Button';

const ROLE_INVITE_PERMISSIONS: Record<string, string[]> = {
  super_admin: ['organization_admin'],
  organization_admin: ['team_admin'],
  team_admin: ['standard_user'],
};

const ROLE_VIEW_PERMISSIONS: Record<string, string[]> = {
  super_admin: ['super_admin', 'organization_admin'],
  organization_admin: ['team_admin'],
  team_admin: ['standard_user'],
};

const ROLE_FILTER_VALUES = [
  'super_admin',
  'organization_admin',
  'team_admin',
  'standard_user',
] as const;

type RoleFilter = (typeof ROLE_FILTER_VALUES)[number];

type UserTarget = { id: string; name: string; email: string };

const BADGE_STYLES = {
  green: 'bg-emerald-50 border border-emerald-200 text-emerald-700',
  amber: 'bg-amber-50 border border-amber-200 text-amber-700',
  blue: 'bg-blue-50 border border-blue-200 text-blue-700',
};

function selectBadge(label: string, color: keyof typeof BADGE_STYLES) {
  return (
    <span
      className={`text-[11px] px-2 py-0.5 rounded-full flex-shrink-0 whitespace-nowrap ${BADGE_STYLES[color]}`}
    >
      {label}
    </span>
  );
}

const PAGE_SIZE = 10;
const INV_PAGE_SIZE = 10;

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

const ResendIcon = () => (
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
    <Button
      variant="ghost"
      icon={isEnabled ? BanIcon : CircleCheckIcon}
      onClick={isEnabled ? onDisable : onEnable}
      disabled={isSuperAdmin}
      data-testid={`um-toggle-${username ?? ''}`}
      title={isEnabled ? disableLabel : enableLabel}
      aria-label={isEnabled ? disableLabel : enableLabel}
    />
    <Button
      variant="ghost-danger"
      icon={TrashIcon}
      onClick={onDelete}
      disabled={isSuperAdmin}
      data-testid={`um-delete-${username ?? ''}`}
      title={deleteLabel}
      aria-label={deleteLabel}
    />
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
  const [emailError, setEmailError] = useState('');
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
  const orgsWithoutAdmin = useMemo<DropdownOption[]>(() => {
    const all = (orgsRaw as any)?.organizations ?? [];
    return all
      .filter((o: any) => o.organization_admin === null)
      .map((o: any) => ({
        value: o.id,
        label: o.name,
        badge: selectBadge(t('editTeamSidebar.available'), 'green'),
      }));
  }, [orgsRaw, t]);

  // teams for the invite target — /teams/ is already scoped to the current user's org
  const teamsForInvite = useMemo<DropdownOption[]>(() => {
    const all = (teamsRaw as any)?.teams ?? [];
    return all
      .filter((team: any) => !team.attributes?.team_admin?.length)
      .map((team: any) => ({
        value: team.id,
        label: team.name,
        badge: selectBadge(t('editTeamSidebar.available'), 'green'),
      }));
  }, [teamsRaw, t]);

  const existingTeamNames = useMemo<string[]>(() => {
    const all = (teamsRaw as any)?.teams ?? [];
    return all.map((t: any) => t.name as string);
  }, [teamsRaw]);

  // team admin's own teams — used when they invite a standard_user
  const myTeams = useMemo<DropdownOption[]>(() => {
    const all = (currentUserTeamsRaw as any)?.teams ?? [];
    return all.map((t: any) => ({
      value: t.id,
      label: t.name,
      description: t.organization ?? '',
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
      setEmailError(t('usersView.inviteModal.invalidEmail'));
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
    <Modal
      isOpen
      onClose={onClose}
      title={t('usersView.inviteModal.title')}
      subtitle={t('usersView.inviteModal.subtitle')}
      footer={
        <>
          <Button
            variant="neutral"
            size="lg"
            onClick={onClose}
            disabled={isLoading}
          >
            {t('buttons.cancel')}
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={handleSend}
            data-testid="invite-send-button"
            disabled={
              isLoading ||
              isCreatingTeam ||
              isCreatingOrg ||
              !email ||
              !!emailError ||
              !EMAIL_RE.test(email.trim()) ||
              orgMode === 'create' ||
              teamMode === 'create' ||
              (showOrgSelector && !targetId)
            }
          >
            {isLoading
              ? t('usersView.inviteModal.sending')
              : t('usersView.inviteModal.send')}
          </Button>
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

        <InviteAdminFields
          email={email}
          onEmailChange={(v) => {
            setEmail(v);
            setApiError('');
            if (emailError) setEmailError('');
          }}
          emailError={emailError}
          message={message}
          onMessageChange={setMessage}
          lang={lang}
          onLangChange={setLang}
          disabled={isLoading || isCreatingOrg || isCreatingTeam}
        />

        {apiError && (
          <div className="flex items-start gap-2 px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg text-[12.5px] text-red-700">
            <span>{apiError}</span>
          </div>
        )}

        {/* Organisation selector (super_admin → org_admin) */}
        {showOrgSelector && (
          <div data-testid="invite-org-selector">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[13.5px] font-medium text-gray-700">
                {t('usersView.inviteModal.orgLabel')}{' '}
                <span className="text-red-500">*</span>
              </label>
              {(orgMode !== null || pendingNewOrg) && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setOrgMode(null);
                    setTargetId('');
                    setPendingNewOrg(false);
                    setPendingOrgName('');
                    setOrgError('');
                  }}
                >
                  {t('buttons.cancel')}
                </Button>
              )}
            </div>

            {pendingNewOrg ? (
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg">
                <span className="text-[14px] text-gray-900">
                  {pendingOrgName}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-primary font-semibold uppercase tracking-wide">
                    {t('usersView.inviteModal.newOrg')}
                  </span>
                  <Button
                    variant="ghost"
                    size="xs"
                    icon={XIcon}
                    aria-label={t('buttons.cancel')}
                    onClick={() => {
                      setTargetId('');
                      setPendingNewOrg(false);
                      setPendingOrgName('');
                      setOrgMode(null);
                    }}
                  />
                </div>
              </div>
            ) : orgMode === null ? (
              <div className="flex gap-2">
                <ActionCard
                  icon={<Building2 size={16} />}
                  title={t('usersView.inviteModal.orgLabel')}
                  description={t('usersView.inviteModal.selectOrgDesc')}
                  onClick={() => setOrgMode('select')}
                />
                <ActionCard
                  icon={<Plus size={16} />}
                  title={t('usersView.inviteModal.createNewOrg')}
                  description={t('usersView.inviteModal.createOrgDesc')}
                  onClick={() => setOrgMode('create')}
                />
              </div>
            ) : orgMode === 'select' ? (
              <Dropdown
                options={orgsWithoutAdmin}
                value={targetId}
                onChange={(val) => {
                  setTargetId(val);
                  if (val) setOrgError('');
                }}
                placeholder={t('usersView.inviteModal.orgPlaceholder')}
                emptyMessage={t('usersView.inviteModal.noOrgsAvailable')}
                searchable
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
          <div data-testid="invite-team-selector">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[13.5px] font-medium text-gray-700">
                {t('usersView.inviteModal.teamLabel')}{' '}
                <span className="text-gray-400 text-[12px] font-normal">
                  {t('usersView.inviteModal.optional')}
                </span>
              </label>
              {(teamMode !== null || pendingNewTeam) && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setTeamMode(null);
                    setTargetId('');
                    setPendingNewTeam(false);
                    setPendingTeamName('');
                    setTeamError('');
                  }}
                >
                  {t('buttons.cancel')}
                </Button>
              )}
            </div>

            {pendingNewTeam ? (
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg">
                <span className="text-[14px] text-gray-900">
                  {pendingTeamName}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-primary font-semibold uppercase tracking-wide">
                    {t('usersView.inviteModal.newTeam')}
                  </span>
                  <Button
                    variant="ghost"
                    size="xs"
                    icon={XIcon}
                    aria-label={t('buttons.cancel')}
                    onClick={() => {
                      setTargetId('');
                      setPendingTeamName('');
                      setPendingNewTeam(false);
                      setTeamMode(null);
                    }}
                  />
                </div>
              </div>
            ) : teamMode === null ? (
              <div className="flex gap-2">
                <ActionCard
                  icon={<Users size={16} />}
                  title={t('usersView.inviteModal.teamLabel')}
                  description={t('usersView.inviteModal.selectTeamDesc')}
                  onClick={() => setTeamMode('select')}
                />
                <ActionCard
                  icon={<Plus size={16} />}
                  title={t('usersView.inviteModal.createNewTeam')}
                  description={t('usersView.inviteModal.createTeamDesc')}
                  onClick={() => setTeamMode('create')}
                />
              </div>
            ) : teamMode === 'select' ? (
              <Dropdown
                options={teamsForInvite}
                value={targetId}
                onChange={setTargetId}
                placeholder={t('usersView.inviteModal.teamPlaceholder')}
                emptyMessage={t('usersView.inviteModal.noTeamsAvailable')}
                searchable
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
    </Modal>
  );
}

function InviteSuccessModal({
  email,
  onClose,
  onViewInvitation,
}: {
  email: string;
  onClose: () => void;
  onViewInvitation: () => void;
}) {
  const { t } = useTranslation();

  return (
    <ConfirmationModal
      variant="success"
      solidIcon
      title={t('usersView.successModal.title')}
      message={
        <>
          {t('usersView.successModal.descriptionStart')}{' '}
          <span className="font-medium text-gray-700">
            &ldquo;{email}&rdquo;
          </span>
        </>
      }
      confirmLabel={t('usersView.successModal.viewUser')}
      onConfirm={onViewInvitation}
      onClose={onClose}
    />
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
  const [disableUser] = useDisableUserMutation();

  return (
    <ConfirmationModal
      variant="warning"
      icon={<BanIcon />}
      title={t('usersView.disableModal.title')}
      message={t('usersView.disableModal.description', { name: user.name })}
      detail={user.email}
      confirmLabel={t('usersView.disableModal.confirm')}
      cancelLabel={t('buttons.cancel')}
      requireConfirmationText={t('usersView.disableModal.confirmWord')}
      confirmationPrompt={
        <>
          {t('usersView.disableModal.typeToConfirm')}{' '}
          <span className="font-semibold text-gray-700">
            &quot;{t('usersView.disableModal.confirmWord')}&quot;
          </span>{' '}
          {t('usersView.disableModal.toConfirm')}
        </>
      }
      confirmationPlaceholder={t('usersView.disableModal.confirmWord')}
      confirmationMismatch={t('usersView.disableModal.nameMismatch')}
      onConfirm={async () => {
        try {
          await disableUser(user.id).unwrap();
          onSuccess();
        } catch {}
      }}
      onClose={onClose}
    />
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
  const [enableUser] = useEnableUserMutation();

  return (
    <ConfirmationModal
      variant="success"
      icon={
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          className="stroke-primary"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
          <path d="m16 11 2 2 4-4" />
        </svg>
      }
      title={t('usersView.enableModal.title')}
      message={t('usersView.enableModal.description', { name: user.name })}
      detail={user.email}
      confirmLabel={t('usersView.enableModal.confirm')}
      cancelLabel={t('buttons.cancel')}
      requireConfirmationText={t('usersView.enableModal.confirmWord')}
      confirmationPrompt={
        <>
          {t('usersView.enableModal.typeToConfirm')}{' '}
          <span className="font-semibold text-gray-700">
            &quot;{t('usersView.enableModal.confirmWord')}&quot;
          </span>{' '}
          {t('usersView.enableModal.toConfirm')}
        </>
      }
      confirmationPlaceholder={t('usersView.enableModal.confirmWord')}
      confirmationMismatch={t('usersView.enableModal.nameMismatch')}
      onConfirm={async () => {
        try {
          await enableUser(user.id).unwrap();
          onSuccess();
        } catch {}
      }}
      onClose={onClose}
    />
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
  const [deleteUserPermanently] = useDeleteUserPermanentlyMutation();

  return (
    <ConfirmationModal
      variant="danger"
      icon={<TrashIcon />}
      title={t('usersView.deleteModal.title')}
      message={t('usersView.deleteModal.description', { name: user.name })}
      detail={user.email}
      confirmLabel={t('usersView.deleteModal.confirm')}
      cancelLabel={t('buttons.cancel')}
      requireConfirmationText={t('usersView.deleteModal.confirmWord')}
      confirmationPrompt={
        <>
          {t('usersView.deleteModal.typeToConfirm')}{' '}
          <span className="font-semibold text-gray-700">
            &quot;{t('usersView.deleteModal.confirmWord')}&quot;
          </span>{' '}
          {t('usersView.deleteModal.toConfirm')}
        </>
      }
      confirmationPlaceholder={t('usersView.deleteModal.confirmWord')}
      confirmationMismatch={t('usersView.deleteModal.nameMismatch')}
      onConfirm={async () => {
        try {
          await deleteUserPermanently(user.id).unwrap();
          onSuccess();
        } catch {}
      }}
      onClose={onClose}
    />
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
  },
  extraColumns?: Column<AccountUser>[]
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
            <Avatar
              firstName={user.firstName}
              lastName={user.lastName}
              size="md"
            />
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
      render: (user) => (
        <Status
          status={user.enabled ? 'active' : 'disabled'}
          label={t(
            user.enabled
              ? 'usersView.statusBadge.active'
              : 'usersView.statusBadge.disabled'
          )}
        />
      ),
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

  if (extraColumns) columns.push(...extraColumns);

  columns.push({
    key: 'actions',
    header: t('usersView.table.actions'),
    widthClass: 'w-[10%]',
    mobilePrimary: true,
    mobileHideLabel: true,
    render: (user) => (
      <RowActions
        isEnabled={user.enabled}
        enableLabel={t('buttons.enable')}
        disableLabel={t('buttons.disable')}
        deleteLabel={t('buttons.delete')}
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

type ResendResult =
  | 'success'
  | 'forbidden'
  | 'notPending'
  | 'emailFailed'
  | 'error';

// What the resend endpoint's error statuses mean for the inviter.
const RESEND_ERRORS: Record<number, ResendResult> = {
  400: 'notPending',
  403: 'forbidden',
  502: 'emailFailed',
};

// Nothing was deleted, so no popup gets the danger variant's trash icon: a
// refused resend is a warning, a failed one an error.
const RESEND_RESULT_VARIANT: Record<
  ResendResult,
  'success' | 'warning' | 'danger'
> = {
  success: 'success',
  forbidden: 'warning',
  notPending: 'warning',
  emailFailed: 'danger',
  error: 'danger',
};

function buildInvitationColumns(
  t: (k: string, o?: any) => string,
  formatDate: (value: string) => string,
  onAction: {
    resend: (id: string) => void;
    cancel: (id: string) => void;
  },
  resendingIds: ReadonlySet<string>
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
          {formatDate(inv.created_at)}
        </span>
      ),
    },
    {
      key: 'expires',
      header: t('usersView.invitations.expires'),
      widthClass: 'w-[13%]',
      render: (inv) => (
        <span className="text-[13.5px] text-gray-500">
          {formatDate(inv.expires_at)}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('usersView.table.status'),
      widthClass: 'w-[14%]',
      render: (inv) => (
        <Status
          status={inv.status}
          label={t(`usersView.invitations.status.${inv.status}`)}
        />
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
        const cancelLabel = t('buttons.cancel');

        return (
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              icon={ResendIcon}
              disabled={!isPending}
              loading={resendingIds.has(inv.id)}
              onClick={() => onAction.resend(inv.id)}
              title={resendLabel}
              aria-label={resendLabel}
            />

            <Button
              variant="ghost-danger"
              icon={TrashIcon}
              onClick={() => onAction.cancel(inv.id)}
              title={cancelLabel}
              aria-label={cancelLabel}
            />
          </div>
        );
      },
    },
  ];
}

export default function AccountsPage() {
  const { t } = useTranslation();
  const { formatDate } = useDateFormat();
  const router = useRouter();
  const dispatch = useDispatch();
  const tourWantsInvite = useSelector(selectTourModalRequest) === 'invite-user';
  const tourWantsFilterOpen = useSelector(selectTourFilterOpenRequest);
  const tourWantsTab = useSelector(selectTourTabRequest);
  const [activeTab, setActiveTab] = useQueryParamState(
    'tab',
    ['allUsers', 'pendingInvitations'] as const,
    'allUsers'
  );

  // The tour drives the active tab directly (rather than waiting for a real
  // click) so a step can show that tab's real content. Guarded to only fire
  // on an actual change — `setActiveTab` goes through `useQueryParamState`'s
  // router.push, and even a shallow push triggers Layout's global
  // `routeChangeStart` PageLoader overlay, which briefly blanks out
  // whatever the tour is trying to spotlight underneath it.
  //
  // Remembers whatever tab the admin was actually on before the tour first
  // touched it, and restores that once the tour stops requesting one
  // (`tourWantsTab` back to null, whether from finishing or being
  // skipped) — otherwise an admin who started the tour from
  // "Pending Invitations" was silently left on "All Users" forever, since
  // the tour's own last step always resets to `allUsers` on its way out.
  const preTourTabRef = useRef<typeof activeTab | null>(null);
  useEffect(() => {
    if (tourWantsTab === 'allUsers' || tourWantsTab === 'pendingInvitations') {
      if (preTourTabRef.current === null) {
        preTourTabRef.current = activeTab;
      }
      if (tourWantsTab !== activeTab) {
        setActiveTab(tourWantsTab);
      }
    } else if (preTourTabRef.current !== null) {
      const restoreTo = preTourTabRef.current;
      preTourTabRef.current = null;
      if (restoreTo !== activeTab) setActiveTab(restoreTo);
    }
  }, [tourWantsTab, activeTab, setActiveTab]);
  const [showInviteModal, setShowInviteModal] = useState(false);

  // The tour's completion screen links here with `?openInvite=1` for its
  // "Invite your first user" CTA — a real click into the real modal (not
  // the tour's own modalRequest mechanism, which only stays open while a
  // tour step is actively asking for it and would block a normal close).
  useEffect(() => {
    if (!router.isReady || router.query.openInvite !== '1') return;
    setShowInviteModal(true);
    const rest = { ...router.query };
    delete rest.openInvite;
    router.replace({ pathname: router.pathname, query: rest }, undefined, {
      shallow: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query.openInvite]);

  const [invitedEmail, setInvitedEmail] = useState('');
  const [disableTarget, setDisableTarget] = useState<UserTarget | null>(null);
  const [enableTarget, setEnableTarget] = useState<UserTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserTarget | null>(null);
  const [successAction, setSuccessAction] = useState<
    'delete' | 'enable' | 'disable' | null
  >(null);
  const [resendingIds, setResendingIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [resendResult, setResendResult] = useState<ResendResult | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useQueryParamState(
    'status',
    ['all', 'active', 'inactive'] as const,
    'all'
  );

  const roleFilter = useMemo(() => {
    const raw = router.query.role;
    const value = Array.isArray(raw) ? raw[0] : raw;

    if (!value) return [];

    const roles = value.split(',').filter(Boolean);

    if (
      roles.length === 0 ||
      roles.some((role) => !ROLE_FILTER_VALUES.includes(role as RoleFilter))
    ) {
      return [];
    }

    return roles as RoleFilter[];
  }, [router.query.role]);

  const setRoleFilter = (roles: RoleFilter[]) => {
    if (!router.isReady) return;

    const nextQuery = { ...router.query };

    if (roles.length === 0) {
      delete nextQuery.role;
    } else {
      nextQuery.role = roles.join(',');
    }

    router.push({ pathname: router.pathname, query: nextQuery }, undefined, {
      shallow: true,
    });
  };
  const [currentPage, setCurrentPage] = useState(1);
  const [invCurrentPage, setInvCurrentPage] = useState(1);

  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const currentUserRole = roleData?.user_data?.role ?? '';
  const allowedRoles = ROLE_INVITE_PERMISSIONS[currentUserRole] ?? [];
  const visibleRoles = ROLE_VIEW_PERMISSIONS[currentUserRole] ?? [];
  // A one-option role filter changes nothing, so only offer it when the viewer sees several roles.
  const showRoleFilter = visibleRoles.length > 1;
  const activeRoleFilter = useMemo(
    () => (roleData && !showRoleFilter ? [] : roleFilter),
    [roleData, showRoleFilter, roleFilter]
  );

  const { data, isLoading, isFetching, refetch } = useListAccountsQuery({
    ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
    ...(activeRoleFilter.length ? { role: activeRoleFilter.join(',') } : {}),
  });
  const hasContextColumn = CONTEXT_COLUMN[currentUserRole] !== null;
  // A team admin gives the Dataspace User role to the members of their team
  // from this table, where the dataspace module is on.
  const dataspaceUserControls = useTeamDataspaceUserControls<AccountUser>(
    currentUserRole === 'team_admin' && isModuleEnabled('dataspace')
  );

  const { data: invitationsData, isLoading: invitationsLoading } =
    useListInvitationsQuery();
  const [cancelInvitation] = useCancelInvitationMutation();
  const [resendInvitation] = useResendInvitationMutation();
  const pendingInvitations = invitationsData?.invitations ?? [];
  const pagedInvitations = pendingInvitations.slice(
    (invCurrentPage - 1) * INV_PAGE_SIZE,
    invCurrentPage * INV_PAGE_SIZE
  );

  const baseUsers = useMemo(() => {
    let all = data?.users ?? [];

    if (currentUserRole === 'super_admin') {
      all = all.filter((u) =>
        u.realm_role?.some((r: string) =>
          ['super_admin', 'organization_admin'].includes(r)
        )
      );
    }

    return all;
  }, [data?.users, currentUserRole]);

  const roleFilteredUsers = useMemo(
    () =>
      activeRoleFilter.length
        ? baseUsers.filter((u) =>
            activeRoleFilter.some((role) => u.realm_role?.includes(role))
          )
        : baseUsers,
    [baseUsers, activeRoleFilter]
  );

  const statusCounts = useMemo(
    () => ({
      all: roleFilteredUsers.length,
      active: roleFilteredUsers.filter((u) => u.enabled).length,
      inactive: roleFilteredUsers.filter((u) => !u.enabled).length,
    }),
    [roleFilteredUsers]
  );

  const filteredUsers = useMemo(
    () =>
      roleFilteredUsers.filter((u) => {
        return (
          statusFilter === 'all' ||
          (statusFilter === 'active' && u.enabled) ||
          (statusFilter === 'inactive' && !u.enabled)
        );
      }),
    [roleFilteredUsers, statusFilter]
  );

  const totalUsers = filteredUsers.length;
  const pagedUsers = filteredUsers.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, activeRoleFilter]);

  useEffect(() => {
    setInvCurrentPage(1);
  }, [activeTab]);

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) + (activeRoleFilter.length ? 1 : 0);

  const filterSections: FilterSection[] = [
    {
      type: 'radio-list',
      label: t('usersView.filters.accountStatus'),
      value: statusFilter,
      onChange: (v) => setStatusFilter(v as 'all' | 'active' | 'inactive'),
      options: [
        {
          value: 'all',
          label: t('usersView.filters.all'),
          count: statusCounts.all,
          dot: null,
        },
        {
          value: 'active',
          label: t('usersView.filters.active'),
          count: statusCounts.active,
          dot: '#10b981',
        },
        {
          value: 'inactive',
          label: t('usersView.filters.inactive'),
          count: statusCounts.inactive,
          dot: '#ef4444',
        },
      ],
    },
    ...(showRoleFilter
      ? ([
          {
            type: 'chip-group-multi',
            label: t('usersView.userTypeLabel'),
            value: roleFilter,
            onChange: (roles) => setRoleFilter(roles as RoleFilter[]),
            options: [
              {
                value: 'organization_admin',
                label: t('usersView.userTypes.organizationAdmin'),
                count: data?.role_counts?.organization_admin ?? 0,
              },
              {
                value: 'team_admin',
                label: t('usersView.userTypes.teamAdmin'),
                count: data?.role_counts?.team_admin ?? 0,
              },
              {
                value: 'standard_user',
                label: t('usersView.userTypes.standardUser'),
                count: data?.role_counts?.standard_user ?? 0,
              },
              {
                value: 'super_admin',
                label: t('usersView.userTypes.superAdmin'),
                count: data?.role_counts?.super_admin ?? 0,
              },
            ].filter((option) =>
              visibleRoles.includes(option.value as RoleFilter)
            ),
          },
        ] satisfies FilterSection[])
      : []),
  ];

  const userColumns = useMemo(
    () =>
      buildUserColumns(
        t,
        currentUserRole,
        {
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
        },
        dataspaceUserControls.extraColumns
      ),
    [t, currentUserRole, dataspaceUserControls.extraColumns]
  );

  const invitationColumns = useMemo(
    () =>
      buildInvitationColumns(
        t,
        formatDate,
        {
          resend: async (id) => {
            setResendingIds((ids) => new Set(ids).add(id));
            try {
              await resendInvitation(id).unwrap();
              setResendResult('success');
            } catch (err: any) {
              setResendResult(RESEND_ERRORS[err?.status] ?? 'error');
            } finally {
              setResendingIds((ids) => {
                const rest = new Set(ids);
                rest.delete(id);
                return rest;
              });
            }
          },
          cancel: (id) => cancelInvitation(id),
        },
        resendingIds
      ),
    [t, formatDate, resendInvitation, cancelInvitation, resendingIds]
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

  return (
    <Layout>
      <TopBar />
      {(showInviteModal || tourWantsInvite) && (
        <InviteUserModal
          onClose={() => {
            // The tour opened this itself and drives when it closes —
            // ignore a manual close (X, backdrop, Escape) while it's active.
            if (tourWantsInvite) return;
            setShowInviteModal(false);
          }}
          onSuccess={(email) => {
            setInvitedEmail(email);
            if (!tourWantsInvite) {
              setShowInviteModal(false);
              return;
            }
            // The tour assistant's interactive invite_user task just
            // actually sent a real invitation (its whole point is to let
            // the admin type into and submit the real form) — end the
            // walkthrough right here instead of continuing into this
            // page's unrelated steps. stopTour() resets modalRequest too,
            // so this also unmounts the modal on the next render.
            dispatch(stopTour());
          }}
          allowedRoles={allowedRoles}
          currentUserRole={currentUserRole}
        />
      )}
      {invitedEmail && (
        <InviteSuccessModal
          email={invitedEmail}
          onClose={() => setInvitedEmail('')}
          onViewInvitation={() => setActiveTab('pendingInvitations')}
        />
      )}
      {disableTarget && (
        <DisableUserModal
          user={disableTarget}
          onClose={() => setDisableTarget(null)}
          onSuccess={() => {
            refetch();
            setDisableTarget(null);
            setSuccessAction('disable');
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
            setSuccessAction('enable');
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
            setSuccessAction('delete');
            if (pagedUsers.length === 1 && currentPage > 1) {
              setCurrentPage((p) => p - 1);
            }
          }}
        />
      )}
      {successAction && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t(`usersView.actionSuccess.${successAction}.title`)}
          message={t(`usersView.actionSuccess.${successAction}.message`)}
          confirmLabel={t('buttons.close')}
          onClose={() => setSuccessAction(null)}
        />
      )}
      {resendResult && (
        <ConfirmationModal
          variant={RESEND_RESULT_VARIANT[resendResult]}
          solidIcon
          icon={
            RESEND_RESULT_VARIANT[resendResult] === 'danger' ? (
              <CircleAlert className="w-7 h-7" strokeWidth={2.2} />
            ) : undefined
          }
          title={t(`usersView.invitations.resendResult.${resendResult}.title`)}
          message={t(
            `usersView.invitations.resendResult.${resendResult}.message`
          )}
          confirmLabel={t('buttons.close')}
          onClose={() => setResendResult(null)}
        />
      )}
      <div className="max-w-[1200px] mx-auto">
        <PageHeading
          title={t('usersView.title')}
          subtitle={t('usersView.description')}
        />

        {isLoading ? (
          <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-6">
              <div className="relative w-full sm:flex-1">
                <SearchInput
                  data-testid="um-user-search"
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder={t('usersView.searchPlaceholder')}
                  debounceMs={300}
                  isLoading={isFetching}
                />
                {isFetching && (
                  <p className="absolute left-0 -bottom-5 text-[12px] text-primary">
                    {t('usersView.searching')}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3 mt-2 sm:mt-0">
                <Button
                  variant="primary"
                  size="lg"
                  icon={UserPlus}
                  onClick={() => setShowInviteModal(true)}
                  className="flex-1 sm:flex-none"
                  data-testid="invite-user-button"
                >
                  {t('usersView.newUserButton')}
                </Button>
                <FilterPanel
                  sections={filterSections}
                  activeCount={activeFilterCount}
                  onClear={() => setStatusFilter('all')}
                  label={t('usersView.filtersButton')}
                  clearLabel={t('usersView.filters.reset')}
                  align="right"
                  className="flex-1 sm:flex-none"
                  testId="accounts-filter"
                  forceOpen={tourWantsFilterOpen}
                />
              </div>
            </div>

            <Tabs
              tabs={[
                {
                  key: 'allUsers',
                  label: t('usersView.tabs.allUsers'),
                  count: totalUsers,
                },
                {
                  key: 'pendingInvitations',
                  label: t('usersView.tabs.pendingInvitations'),
                  count: pendingInvitations.filter(
                    (inv) => inv.status === 'pending'
                  ).length,
                },
              ]}
              activeKey={activeTab}
              onChange={setActiveTab}
            />

            <div
              data-testid="accounts-table"
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm"
            >
              {activeTab === 'pendingInvitations' && (
                <>
                  <EntityTable
                    bare
                    columns={invitationColumns}
                    rows={pagedInvitations as InvitationRow[]}
                    rowKey={(inv) => inv.id}
                    isLoading={invitationsLoading}
                    loadingState={
                      <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
                        <PageLoader />
                      </div>
                    }
                    minWidthClass="min-w-[900px]"
                    emptyState={
                      <EmptyState
                        variant="flat"
                        icon={Mail}
                        title={t('usersView.invitations.noInvitations')}
                        description={t(
                          'usersView.invitations.noInvitationsDescription'
                        )}
                      />
                    }
                  />

                  {pendingInvitations.length > 0 && (
                    <div className="border-t border-gray-100 px-4 sm:px-6 py-4 bg-white">
                      <Pagination
                        currentPage={invCurrentPage}
                        totalItems={pendingInvitations.length}
                        pageSize={INV_PAGE_SIZE}
                        onPageChange={setInvCurrentPage}
                      />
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
                    loadingState={
                      <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
                        <PageLoader />
                      </div>
                    }
                    minWidthClass={
                      hasContextColumn || dataspaceUserControls.extraColumns
                        ? 'min-w-[980px]'
                        : 'min-w-[820px]'
                    }
                    emptyState={
                      <EmptyState
                        variant="flat"
                        icon={searchQuery ? Search : Users}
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
                      />
                    }
                  />
                  <div className="border-t border-gray-100 px-4 sm:px-6 py-4 bg-white">
                    <Pagination
                      currentPage={currentPage}
                      totalItems={totalUsers}
                      pageSize={PAGE_SIZE}
                      onPageChange={setCurrentPage}
                    />
                  </div>
                  {dataspaceUserControls.belowTable}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
