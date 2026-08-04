import { useState } from 'react';
import { Mail, UserCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ActionCard } from './ActionCard';
import { InviteAdminFields } from './InviteAdminFields';
import AdminUserSelect from '../sidebars/AdminUserSelect';

export interface AdminSelectorResult {
  mode: 'invite' | 'existing' | null;
  userId: string | null;
  username: string;
  email: string;
  message: string;
  lang: 'EN' | 'FR';
}

export const EMPTY_ADMIN_RESULT: AdminSelectorResult = {
  mode: null,
  userId: null,
  username: '',
  email: '',
  message: '',
  lang: 'EN',
};

interface AdminSelectorProps {
  variant: 'org' | 'team';
  label: string;
  required?: boolean;
  onChange: (result: AdminSelectorResult) => void;
  /** External validation error shown on the email field (e.g. email already exists). */
  emailError?: string;
  /** Exclude this user from the dropdown (current admin in edit flows). */
  currentAdminId?: string;
  /** Exclude this team from "admin of" check (team being edited). */
  excludeTeamId?: string;
  /** Only list admins not yet assigned to any team. */
  onlyUnassigned?: boolean;
  showPendingBanner?: boolean;
  pendingBannerTitle?: string;
  pendingBannerDesc?: string;
  inviteNote?: string;
}

export function AdminSelector({
  variant,
  label,
  required,
  onChange,
  emailError,
  currentAdminId,
  excludeTeamId,
  onlyUnassigned,
  showPendingBanner,
  pendingBannerTitle,
  pendingBannerDesc,
  inviteNote,
}: AdminSelectorProps) {
  const { t } = useTranslation();

  const [mode, setMode] = useState<'invite' | 'existing' | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [lang, setLang] = useState<'EN' | 'FR'>('EN');

  const isOrg = variant === 'org';
  const color = isOrg ? '#56a09a' : '#5ca69e';

  const emit = (patch: Partial<AdminSelectorResult>) =>
    onChange({ mode, userId, username, email, message, lang, ...patch });

  const handleModeChange = (newMode: 'invite' | 'existing' | null) => {
    setMode(newMode);
    setUserId(null);
    setUsername('');
    setEmail('');
    setMessage('');
    setLang('EN');
    onChange({
      mode: newMode,
      userId: null,
      username: '',
      email: '',
      message: '',
      lang: 'EN',
    });
  };

  const labels = isOrg
    ? {
        select: t('createOrgModal.selectExistingAdminBtn'),
        selectDesc: t('createOrgModal.selectExistingAdminDesc'),
        invite: t('createOrgModal.inviteNewAdmin'),
        inviteDesc: t('createOrgModal.inviteNewAdminDesc'),
        cancel: t('editOrgSidebar.cancelChange'),
      }
    : {
        select: t('editTeamSidebar.selectExistingUser'),
        selectDesc: t('createTeamModal.selectExistingUserDesc'),
        invite: t('editTeamSidebar.inviteNewAdmin'),
        inviteDesc: t('createTeamModal.inviteNewAdminDesc'),
        cancel: t('editTeamSidebar.cancelChange'),
      };

  const userSelectLabels = {
    placeholder: isOrg
      ? t('addOrgSidebar.selectUser')
      : t('addTeamSidebar.selectUser'),
    search: t('addTeamSidebar.searchForUsers'),
    loading: t('editTeamSidebar.loading'),
    noUsers: isOrg
      ? t('addOrgSidebar.noUsersFound')
      : t('addTeamSidebar.noUsersFound'),
    disabled: t('editTeamSidebar.disabled'),
    available: t('editTeamSidebar.available'),
    adminOf: (team: string) => t('editTeamSidebar.adminOf', { team }),
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className="block text-[13.5px] font-medium text-gray-700">
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
        {mode !== null && (
          <button
            type="button"
            onClick={() => handleModeChange(null)}
            className="text-[12.5px] text-gray-400 hover:text-gray-600 transition-colors"
          >
            {labels.cancel}
          </button>
        )}
      </div>

      {mode === null && (
        <div className="flex gap-2">
          <ActionCard
            icon={<UserCheck size={16} />}
            title={labels.select}
            description={labels.selectDesc}
            color={color}
            onClick={() => handleModeChange('existing')}
          />
          <ActionCard
            icon={<Mail size={16} />}
            title={labels.invite}
            description={labels.inviteDesc}
            color={color}
            onClick={() => handleModeChange('invite')}
          />
        </div>
      )}

      {mode === 'existing' && (
        <AdminUserSelect
          selectedUserId={userId}
          selectedUsername={username}
          onSelect={(u) => {
            setUserId(u.id);
            setUsername(u.username ?? '');
            emit({ userId: u.id, username: u.username ?? '' });
          }}
          excludeUserId={currentAdminId}
          excludeTeamId={excludeTeamId}
          onlyUnassigned={onlyUnassigned}
          variant={variant}
          labels={userSelectLabels}
        />
      )}

      {mode === 'invite' && (
        <div className="space-y-3 p-4 border border-gray-200 rounded-xl bg-gray-50">
          {showPendingBanner && pendingBannerTitle && (
            <div className="bg-blue-50 border border-blue-100 rounded-lg p-3">
              <p className="text-sm font-medium text-blue-700">
                {pendingBannerTitle}
              </p>
              {pendingBannerDesc && (
                <p className="text-xs text-blue-600 mt-0.5">
                  {pendingBannerDesc}
                </p>
              )}
            </div>
          )}
          <InviteAdminFields
            email={email}
            onEmailChange={(v) => {
              setEmail(v);
              emit({ email: v });
            }}
            emailError={emailError}
            message={message}
            onMessageChange={(v) => {
              setMessage(v);
              emit({ message: v });
            }}
            lang={lang}
            onLangChange={(v) => {
              setLang(v);
              emit({ lang: v });
            }}
          />
          {inviteNote && (
            <p className="text-[12.5px] text-gray-400 leading-relaxed">
              {inviteNote}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
