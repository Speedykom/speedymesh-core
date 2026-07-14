import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { X, ChevronDown, Mail, Check } from 'lucide-react';
import { toast } from 'react-toastify';
import { useRouter } from 'next/router';
import {
  useCreateTeamMutation,
  useDeleteTeamMutation,
  useListUsersWithTeamRolesQuery,
  useSendInvitationMutation,
} from '@/modules/admin/admin';

export default function CreateTeamModal({
  isOpen,
  onClose,
  organization_name,
}: {
  isOpen: boolean;
  onClose: () => void;
  organization_name: string;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [createTeam, { isLoading }] = useCreateTeamMutation();
  const [deleteTeam] = useDeleteTeamMutation();
  const [sendInvitation, { isLoading: isSendingInvite }] =
    useSendInvitationMutation();
  const [createdTeam, setCreatedTeam] = useState<{
    name: string;
    id: string;
  } | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm();

  const [inviteMode, setInviteMode] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<{
    id: string;
    username: string;
  } | null>(null);
  const [message, setMessage] = useState('');

  const { data: usersResponse, isLoading: isUsersLoading } =
    useListUsersWithTeamRolesQuery();
  const users = usersResponse?.users || [];

  const filteredUsers =
    Array.isArray(users) && !isUsersLoading
      ? users.filter((u: any) =>
          u.username?.toLowerCase().includes(searchQuery.toLowerCase())
        )
      : [];

  useEffect(() => {
    if (!isOpen) {
      reset();
      setSelectedUser(null);
      setInviteMode(false);
      setDropdownOpen(false);
      setSearchQuery('');
      setMessage('');
      setCreatedTeam(null);
    }
  }, [isOpen, reset]);

  async function onSubmit(data: any) {

    if (!organization_name) {
      toast.error(t('addTeamSidebar.errors.unexpectedError'));
      return;
    }

    // Step 1: create the team
    let newTeamId = '';
    try {
      const result = await createTeam({
        team_name: data.teamName,
        team_admin_id: inviteMode ? '' : (selectedUser?.id ?? ''),
        organization_name,
      }).unwrap();
      newTeamId = result?.created_group?.id ?? '';
    } catch (err: any) {
      const msg = err?.data?.error || '';
      if (msg.includes('Sibling group named') || msg.includes('already exists')) {
        reset();
        toast.error(t('addTeamSidebar.errors.teamNameAlreadyExists'));
      } else {
        toast.error(t('addTeamSidebar.errors.unexpectedError'));
      }
      return;
    }

    // Step 2: send invitation (invite mode only, email provided) — roll back team on failure
    if (inviteMode && data.adminEmail?.trim()) {
      try {
        await sendInvitation({
          email: data.adminEmail,
          role: 'team_admin',
          target_id: newTeamId,
          message: message || undefined,
          lang: i18n.language?.toUpperCase().slice(0, 2) || 'EN',
        }).unwrap();
      } catch (err: any) {
        // Roll back: delete the team that was just created
        try {
          await deleteTeam({ id: newTeamId }).unwrap();
        } catch {}
        const msg =
          err?.data?.error || t('addTeamSidebar.errors.unexpectedError');
        toast.error(msg);
        return;
      }
    }

    setCreatedTeam({ name: data.teamName, id: newTeamId });
  }

  if (!isOpen) return null;

  if (createdTeam) {
    return (
      <div className="fixed inset-0 z-[10000] flex items-center justify-center">
        <div className="absolute inset-0 bg-black/50" onClick={onClose} />
        <div className="relative bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 z-10 p-8 flex flex-col items-center text-center">
          <div className="w-16 h-16 bg-primary rounded-full flex items-center justify-center mb-5">
            <Check size={32} className="text-white" strokeWidth={3} />
          </div>
          <h2 className="text-xl font-semibold text-gray-900 mb-2">
            {t('createTeamModal.successTitle')}
          </h2>
          <p className="text-sm text-gray-500 mb-7">
            {t('createTeamModal.successDesc', { name: createdTeam.name })}
          </p>
          <button
            onClick={() => {
              router.push('/organizations/teams');
              onClose();
            }}
            className="w-full px-4 py-2.5 bg-primary hover:bg-primary-hover text-white text-sm font-medium rounded-lg transition-colors"
          >
            {t('createTeamModal.viewUserBtn')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />

      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md mx-4 z-10">
        {/* Header */}
        <div className="flex items-start justify-between p-6 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              {t('createTeamModal.title')}
            </h2>
            <p className="text-sm text-gray-500 mt-0.5">
              {t('createTeamModal.subtitle')}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-100 rounded-lg transition-colors ml-4"
          >
            <X size={18} className="text-gray-500" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 pb-2 space-y-5">
          {/* Team Name */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-gray-700">
              {t('createTeamModal.teamNameLabel')}
              <span className="text-red-500 ml-0.5">*</span>
            </label>
            <input
              type="text"
              placeholder={t('createTeamModal.teamNamePlaceholder')}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
              {...register('teamName', {
                required: t(
                  'addTeamSidebar.managementValidationFields.teamName'
                ),
                minLength: {
                  value: 3,
                  message: t('addTeamSidebar.teamNameMinLength'),
                },
              })}
            />
            {errors.teamName && (
              <p className="text-red-500 text-xs">
                {errors.teamName.message as string}
              </p>
            )}
          </div>

          {/* Admin section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-medium text-gray-700">
                {t('createTeamModal.selectAdminLabel')}
              </label>
              {!inviteMode && (
                <button
                  type="button"
                  onClick={() => setInviteMode(true)}
                  className="text-sm text-primary hover:text-primary-hover font-medium"
                >
                  {t('createTeamModal.inviteNewAdmin')}
                </button>
              )}
            </div>

            {!inviteMode ? (
              /* Existing user dropdown */
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setDropdownOpen((o) => !o)}
                  className="flex justify-between items-center w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm text-left focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary hover:border-gray-400 transition-colors"
                >
                  <span
                    className={selectedUser ? 'text-gray-900' : 'text-gray-400'}
                  >
                    {selectedUser
                      ? selectedUser.username
                      : t('addTeamSidebar.selectUser')}
                  </span>
                  <ChevronDown
                    size={16}
                    className={`text-gray-400 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {dropdownOpen && (
                  <div className="absolute z-20 mt-1 w-full bg-white rounded-lg shadow-lg border border-gray-200">
                    <div className="p-2 border-b border-gray-100">
                      <input
                        type="text"
                        placeholder={t('addTeamSidebar.searchForUsers')}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-sm outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                      />
                    </div>
                    <ul className="max-h-44 overflow-y-auto">
                      {filteredUsers.length > 0 ? (
                        filteredUsers.map((user: any) => (
                          <li
                            key={user.id}
                            onClick={() => {
                              setSelectedUser({
                                id: user.id,
                                username: user.username,
                              });
                              setDropdownOpen(false);
                              setSearchQuery('');
                            }}
                            className="px-3 py-2.5 hover:bg-gray-50 cursor-pointer text-sm text-gray-800 border-b border-gray-50 last:border-b-0 transition-colors"
                          >
                            {user.username}
                          </li>
                        ))
                      ) : (
                        <li className="px-3 py-2.5 text-sm text-gray-400">
                          {t('addTeamSidebar.noUsersFound')}
                        </li>
                      )}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              /* Invite new admin form */
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setInviteMode(false)}
                  className="text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1"
                >
                  {t('createTeamModal.backToSelection')}
                </button>

                {/* Pending activation banner */}
                <div className="bg-blue-50 border border-blue-100 rounded-lg p-3">
                  <p className="text-sm font-medium text-blue-700">
                    {t('createTeamModal.pendingTitle')}
                  </p>
                  <p className="text-xs text-blue-600 mt-0.5">
                    {t('createTeamModal.pendingDesc')}
                  </p>
                </div>

                {/* Email */}
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-gray-700">
                    {t('createTeamModal.emailLabel')}
                    <span className="text-red-500 ml-0.5">*</span>
                  </label>
                  <div className="relative">
                    <Mail
                      size={15}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    />
                    <input
                      type="email"
                      placeholder={t('createTeamModal.emailPlaceholder')}
                      className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                      {...register('adminEmail', {
                        pattern: {
                          value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                          message: 'Invalid email address',
                        },
                      })}
                    />
                  </div>
                  {errors.adminEmail && (
                    <p className="text-red-500 text-xs">
                      {errors.adminEmail.message as string}
                    </p>
                  )}
                </div>

                {/* Invitation message */}
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-gray-700">
                    {t('createTeamModal.messageLabel')}
                  </label>
                  <textarea
                    placeholder={t('createTeamModal.messagePlaceholder')}
                    maxLength={300}
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary resize-none"
                  />
                  <p className="text-xs text-gray-400">
                    {t('createTeamModal.charCounter', {
                      count: message.length,
                    })}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
          >
            {t('createTeamModal.cancelBtn')}
          </button>
          <button
            type="button"
            onClick={handleSubmit(onSubmit)}
            disabled={isLoading || isSendingInvite}
            className="flex-1 px-4 py-2 bg-primary hover:bg-primary-hover text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
          >
            {isLoading || isSendingInvite
              ? t('createTeamModal.creating')
              : t('createTeamModal.createBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
