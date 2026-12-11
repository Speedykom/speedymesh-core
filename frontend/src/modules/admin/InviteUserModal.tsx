import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Users, Plus, X as XIcon } from 'lucide-react';

import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import { ActionCard } from '@/common/components/SuperAdmin/shared/ActionCard';
import { InlineCreator } from '@/common/components/SuperAdmin/shared/InlineCreator';
import { InviteAdminFields } from '@/common/components/SuperAdmin/shared/InviteAdminFields';

import {
  useSendInvitationMutation,
  useCreateTeamMutation,
  useCreateOrganizationMutation,
  useListOrganizationsQuery,
  useListTeamsQuery,
} from '@/modules/admin/admin';
import { EMAIL_RE } from '@/common/components/SuperAdmin/shared/types';
import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';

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

export function InviteUserModal({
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

  const orgsWithoutAdmin = useMemo(() => {
    const all = (orgsRaw as any)?.organizations ?? [];
    return all
      .filter((o: any) => o.organization_admin === null)
      .map((o: any) => ({
        value: o.id,
        label: o.name,
        badge: selectBadge(t('editTeamSidebar.available'), 'green'),
      }));
  }, [orgsRaw, t]);

  const teamsForInvite = useMemo(() => {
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

  const myTeams = useMemo(() => {
    const all = (currentUserTeamsRaw as any)?.teams ?? [];
    return all.map((t: any) => ({
      value: t.id,
      label: t.name,
      description: t.organization ?? '',
    }));
  }, [currentUserTeamsRaw]);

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
    const showOrgSelector = role === 'organization_admin';
    const showTeamSelectorForAdmin = role === 'team_admin';
    if (showOrgSelector && !targetId) {
      setOrgError(t('usersView.inviteModal.orgRequired'));
      return;
    }
    if (showTeamSelectorForAdmin && !targetId) {
      setTeamError(t('usersView.inviteModal.teamRequired'));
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
              (showOrgSelector && !targetId) ||
              (showTeamSelectorForAdmin && !targetId)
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
        <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3">
          <p className="text-[13.5px] font-semibold text-blue-700">
            {t('usersView.inviteModal.roleInfo')}: {roleLabel}
          </p>
          <p className="text-[13px] text-blue-500 mt-0.5">{roleNote}</p>
        </div>

        <InviteAdminFields
          email={email}
          onEmailChange={(v: string) => {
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
                onChange={(val: string) => {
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
                onCreated={(_: any, name: string) => {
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

        {showTeamSelectorForAdmin && (
          <div data-testid="invite-team-selector">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[13.5px] font-medium text-gray-700">
                {t('usersView.inviteModal.teamLabel')}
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
                onCreated={(_: any, name: string) => {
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
