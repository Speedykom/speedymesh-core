import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Users } from 'lucide-react';
import {
  useCreateOrganizationMutation,
  useCreateTeamMutation,
} from '@/modules/admin/admin';

interface InlineCreatorProps {
  type: 'org' | 'team';
  orgName?: string;
  existingTeamNames?: string[];
  onCreated: (id: string, name: string) => void;
  onCancel: () => void;
  /** Skip the API call — validate only, then call onCreated('', name). Parent owns creation. */
  deferred?: boolean;
}

export function InlineCreator({
  type,
  orgName = '',
  existingTeamNames = [],
  onCreated,
  onCancel,
  deferred = false,
}: InlineCreatorProps) {
  const { t } = useTranslation();
  const [createOrganization, { isLoading: isCreatingOrg }] =
    useCreateOrganizationMutation();
  const [createTeam, { isLoading: isCreatingTeam }] = useCreateTeamMutation();

  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const isOrg = type === 'org';
  const isLoading = !deferred && (isOrg ? isCreatingOrg : isCreatingTeam);
  const trimmed = name.trim();

  const nameTaken = useMemo(
    () =>
      !isOrg &&
      !!trimmed &&
      existingTeamNames.some((n) => n.toLowerCase() === trimmed.toLowerCase()),
    [isOrg, trimmed, existingTeamNames]
  );

  const config = isOrg
    ? {
        Icon: Building2,
        header: t('usersView.inviteModal.createNewOrg'),
        label: t('createOrgModal.orgNameLabel'),
        placeholder: t('createOrgModal.orgNamePlaceholder'),
        cancelBtn: t('createOrgModal.cancelBtn'),
        createBtn: t('createOrgModal.createBtn'),
        creatingBtn: t('createOrgModal.creatingBtn'),
      }
    : {
        Icon: Users,
        header: t('usersView.inviteModal.createNewTeam'),
        label: t('createTeamModal.teamNameLabel'),
        placeholder: t('createTeamModal.teamNamePlaceholder'),
        cancelBtn: t('createTeamModal.cancelBtn'),
        createBtn: t('createTeamModal.createBtn'),
        creatingBtn: t('createTeamModal.creating'),
      };

  const handleCreate = async () => {
    if (!trimmed) {
      setError(
        t(
          isOrg
            ? 'addOrgSidebar.orgName'
            : 'addTeamSidebar.managementValidationFields.teamName'
        )
      );
      return;
    }
    if (trimmed.length < 3) {
      setError(
        t(
          isOrg
            ? 'addOrgSidebar.orgNameMinLength'
            : 'addTeamSidebar.teamNameMinLength'
        )
      );
      return;
    }
    if (nameTaken) return;
    setError('');

    if (deferred) {
      onCreated('', trimmed);
      return;
    }

    try {
      if (isOrg) {
        const result = await createOrganization({
          body: { name: trimmed },
        }).unwrap();
        onCreated(result.id, trimmed);
      } else {
        const result = await createTeam({
          team_name: trimmed,
          organization_name: orgName,
        } as any).unwrap();
        const teamId = result?.id ?? result?.created_group?.id ?? '';
        onCreated(teamId, trimmed);
      }
    } catch (err: any) {
      const msg: string = (err?.data?.error ?? '').toLowerCase();
      setError(
        msg.includes('already exists')
          ? t(
              isOrg
                ? 'usersView.inviteModal.errorOrgExists'
                : 'usersView.inviteModal.errorTeamExists'
            )
          : t(
              isOrg
                ? 'usersView.inviteModal.errorOrgCreate'
                : 'addTeamSidebar.errors.unexpectedError'
            )
      );
    }
  };

  const borderColor = 'rgb(var(--color-primary) / 0.3)';
  const bgColor = 'rgb(var(--color-primary) / 0.08)';

  return (
    <div
      className="mt-3 rounded-xl overflow-hidden"
      style={{ border: `1px solid ${borderColor}` }}
    >
      <div
        className="flex items-center gap-2 px-4 py-2.5 border-b"
        style={{ background: bgColor, borderColor: borderColor }}
      >
        <config.Icon size={13} style={{ color: 'rgb(var(--color-primary))' }} />
        <span
          className="text-[12px] font-semibold uppercase tracking-wide"
          style={{ color: 'rgb(var(--color-primary))' }}
        >
          {config.header}
        </span>
      </div>

      <div className="px-4 py-4 bg-gray-50/60">
        <div className="flex flex-col gap-1.5">
          <label className="text-[13.5px] font-medium text-gray-700">
            {config.label} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              const v = e.target.value;
              setName(v);
              const tr = v.trim();
              if (tr.length > 0 && tr.length < 3) {
                setError(
                  t(
                    isOrg
                      ? 'addOrgSidebar.orgNameMinLength'
                      : 'addTeamSidebar.teamNameMinLength'
                  )
                );
              } else {
                setError('');
              }
            }}
            placeholder={config.placeholder}
            disabled={isLoading}
            autoFocus
            className={`block w-full px-3.5 py-2.5 bg-white border rounded-lg text-[14px] text-gray-900 outline-none placeholder-gray-400 shadow-sm transition-all ${
              error || nameTaken
                ? 'border-red-400 ring-1 ring-red-300'
                : trimmed.length >= 3
                  ? 'border-green-400 ring-1 ring-green-300'
                  : 'border-gray-200'
            }`}
            onFocus={(e) => {
              if (!error && !nameTaken && trimmed.length < 3) {
                e.currentTarget.style.borderColor = 'rgb(var(--color-primary))';
                e.currentTarget.style.boxShadow =
                  '0 0 0 1px rgb(var(--color-primary))';
              }
            }}
            onBlur={(e) => {
              if (!error && !nameTaken && trimmed.length < 3) {
                e.currentTarget.style.borderColor = '';
                e.currentTarget.style.boxShadow = '';
              }
            }}
          />
          {/* Live validation hint for both org and team */}
          {trimmed.length > 0 && (
            <p
              className={`text-[12px] flex items-center gap-1.5 ${nameTaken ? 'text-red-500' : trimmed.length >= 3 ? 'text-green-600' : 'text-amber-500'}`}
            >
              <span
                className={`inline-block w-1.5 h-1.5 rounded-full flex-shrink-0 ${nameTaken ? 'bg-red-500' : trimmed.length >= 3 ? 'bg-green-500' : 'bg-amber-400'}`}
              />
              {nameTaken
                ? t(
                    isOrg
                      ? 'usersView.inviteModal.errorOrgExists'
                      : 'usersView.inviteModal.errorTeamExists'
                  )
                : trimmed.length < 3
                  ? t(
                      isOrg
                        ? 'addOrgSidebar.orgNameMinLength'
                        : 'addTeamSidebar.teamNameMinLength'
                    )
                  : t(
                      isOrg
                        ? 'usersView.inviteModal.orgNameAvailable'
                        : 'usersView.inviteModal.teamNameAvailable'
                    )}
            </p>
          )}
          {error && trimmed.length === 0 && (
            <p className="text-[12px] text-red-500">{error}</p>
          )}
        </div>

        <div className="flex gap-2 mt-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            className="flex-1 py-2 rounded-lg border border-gray-200 text-[13.5px] font-medium text-gray-600 hover:bg-gray-100 transition-colors disabled:opacity-50"
          >
            {config.cancelBtn}
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={isLoading || !trimmed || nameTaken || trimmed.length < 3}
            className="flex-[2] py-2 rounded-lg text-white text-[13.5px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ background: 'rgb(var(--color-primary))' }}
          >
            {isLoading ? config.creatingBtn : config.createBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
