import {
  useAddUsersToTeamMutation,
  useGetUsersWithNoTeamsMutation,
  useSendInvitationMutation,
} from '@/modules/admin/admin';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Users, Mail, Search, Check } from 'lucide-react';

interface AddTeamMemberProps {
  id: string;
  isOpen: boolean;
  onClose: () => void;
}

interface UserWithNoTeam {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
}

type Mode = 'existing' | 'invite';
type Step = 'form' | 'success';

export default function AddTeamMember({ id, isOpen, onClose }: AddTeamMemberProps) {
  const [addUserToTeam, { isLoading: isAdding }] = useAddUsersToTeamMutation();
  const [getUsersWithNoTeams] = useGetUsersWithNoTeamsMutation();
  const [sendInvitation, { isLoading: isSending }] = useSendInvitationMutation();
  const { t, i18n } = useTranslation();

  const [mode, setMode] = useState<Mode>('existing');
  const [step, setStep] = useState<Step>('form');

  // Existing users state
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState<UserWithNoTeam[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);

  // Invite state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [emailError, setEmailError] = useState('');

  // API error
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setMode('existing');
      setStep('form');
      setSelectedUsers([]);
      setSearchQuery('');
      setInviteEmail('');
      setInviteMessage('');
      setEmailError('');
      setApiError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || mode !== 'existing') return;
    const fetchUsers = async () => {
      try {
        setIsLoadingUsers(true);
        const response = await getUsersWithNoTeams({ search: searchQuery }).unwrap();
        setUsers(response.users || []);
      } finally {
        setIsLoadingUsers(false);
      }
    };
    const timer = setTimeout(fetchUsers, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, getUsersWithNoTeams, isOpen, mode]);

  if (!isOpen) return null;

  const getUserDisplayName = (user: UserWithNoTeam) =>
    user.firstName && user.lastName ? `${user.firstName} ${user.lastName}` : user.username;

  const toggleUser = (userId: string) =>
    setSelectedUsers((prev) =>
      prev.includes(userId) ? prev.filter((x) => x !== userId) : [...prev, userId]
    );

  const handleAddExisting = async () => {
    setApiError(null);
    try {
      await addUserToTeam({ user_ids: selectedUsers, team_id: id }).unwrap();
      setStep('success');
    } catch {
      setApiError(t('addMemberSidebar.errorGeneric'));
    }
  };

  const validateEmail = (email: string) =>
    /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(email);

  const handleSendInvite = async () => {
    if (!validateEmail(inviteEmail)) {
      setEmailError(t('addMemberSidebar.validation.invalidEmail'));
      return;
    }
    setEmailError('');
    setApiError(null);
    try {
      await sendInvitation({
        email: inviteEmail,
        role: 'standard_user',
        target_id: id,
        message: inviteMessage.trim() || undefined,
        lang: i18n.language?.startsWith('fr') ? 'fr' : 'en',
      }).unwrap();
      setStep('success');
    } catch (err: any) {
      const raw: string = err?.data?.error || err?.error || String(err);
      if (/already.*invited|pending.*invitation/i.test(raw)) {
        setApiError(t('addMemberSidebar.errorAlreadyInvited') || 'This email has already been invited.');
      } else {
        setApiError(t('addMemberSidebar.errorGeneric'));
      }
    }
  };

  const isSubmitting = isAdding || isSending;

  // ── Success screen ──────────────────────────────────────────────────────────
  if (step === 'success') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center">
        <div className="absolute inset-0 bg-black/40" onClick={onClose} />
        <div className="relative bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-8 flex flex-col items-center text-center">
          <div className="w-16 h-16 bg-primary rounded-full flex items-center justify-center mb-4">
            <Check className="w-8 h-8 text-white" strokeWidth={2.5} />
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-1">
            {mode === 'invite'
              ? t('addMemberSidebar.successInviteTitle') || 'Invitation Sent!'
              : t('addMemberSidebar.successAddTitle') || 'Members Added!'}
          </h2>
          <p className="text-sm text-gray-500 mb-6">
            {mode === 'invite'
              ? t('addMemberSidebar.successInviteDesc') || `An invitation has been sent to ${inviteEmail}.`
              : t('addMemberSidebar.successAddDesc') || 'The selected users have been added to the team.'}
          </p>
          <button
            onClick={() => { onClose(); window.location.reload(); }}
            className="w-full px-4 py-2.5 bg-primary hover:bg-primary/90 text-white text-sm font-medium rounded-lg transition-colors"
          >
            {t('addMemberSidebar.done') || 'Done'}
          </button>
        </div>
      </div>
    );
  }

  // ── Form screen ─────────────────────────────────────────────────────────────
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md mx-4 flex flex-col max-h-[90vh]">

        {/* Header */}
        <div className="flex items-start justify-between px-6 py-5 border-b border-gray-100">
          <div>
            <h2 className="text-base font-semibold text-gray-900">
              {t('addMemberSidebar.addTeamMember')}
            </h2>
            <p className="text-sm text-gray-500 mt-0.5">
              {t('addMemberSidebar.addTeamMemberContent')}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors ml-4 mt-0.5">
            <X size={18} />
          </button>
        </div>

        {/* Mode selector */}
        <div className="grid grid-cols-2 gap-3 px-6 pt-5">
          <button
            onClick={() => { setMode('existing'); setApiError(null); }}
            className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all text-left ${
              mode === 'existing'
                ? 'border-primary bg-primary/5'
                : 'border-gray-200 hover:border-gray-300 bg-white'
            }`}
          >
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${mode === 'existing' ? 'bg-primary text-white' : 'bg-gray-100 text-gray-500'}`}>
              <Users size={18} />
            </div>
            <div>
              <p className={`text-sm font-semibold ${mode === 'existing' ? 'text-primary' : 'text-gray-700'}`}>
                {t('addMemberSidebar.addExisting')}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                {t('addMemberSidebar.addExistingDesc') || 'Add an existing user'}
              </p>
            </div>
          </button>

          <button
            onClick={() => { setMode('invite'); setApiError(null); }}
            className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all text-left ${
              mode === 'invite'
                ? 'border-primary bg-primary/5'
                : 'border-gray-200 hover:border-gray-300 bg-white'
            }`}
          >
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${mode === 'invite' ? 'bg-primary text-white' : 'bg-gray-100 text-gray-500'}`}>
              <Mail size={18} />
            </div>
            <div>
              <p className={`text-sm font-semibold ${mode === 'invite' ? 'text-primary' : 'text-gray-700'}`}>
                {t('addMemberSidebar.inviteByEmail') || 'Invite by Email'}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                {t('addMemberSidebar.inviteByEmailDesc') || 'Send an email invitation'}
              </p>
            </div>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4">

          {mode === 'existing' && (
            <>
              <div className="relative mb-3">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary bg-white"
                  placeholder={t('addMemberSidebar.searchUsers')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <p className="text-xs text-gray-400 mb-3">{t('addMemberSidebar.selectExistingUsers')}</p>
              <div className="space-y-2">
                {isLoadingUsers ? (
                  <div className="text-center py-8 text-gray-400 text-sm">Loading...</div>
                ) : users.length > 0 ? (
                  users.map((user) => (
                    <div
                      key={user.id}
                      onClick={() => toggleUser(user.id)}
                      className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50 cursor-pointer transition-colors"
                    >
                      <div className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${selectedUsers.includes(user.id) ? 'border-primary bg-primary' : 'border-gray-300 bg-white'}`}>
                        {selectedUsers.includes(user.id) && (
                          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                            <path d="M2 5l2.5 2.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </div>
                      <div className="w-8 h-8 bg-primary rounded-full flex items-center justify-center text-white text-xs font-semibold flex-shrink-0">
                        {getUserDisplayName(user).charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{getUserDisplayName(user)}</p>
                        <p className="text-xs text-gray-400 truncate">{user.email}</p>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-8 text-gray-400 text-sm">
                    {t('addMemberSidebar.noUsersFound')}
                  </div>
                )}
              </div>
            </>
          )}

          {mode === 'invite' && (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('addMemberSidebar.emailLabel')} *
                </label>
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => { setInviteEmail(e.target.value); setEmailError(''); }}
                  className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary bg-white ${emailError ? 'border-red-400' : 'border-gray-200'}`}
                  placeholder={t('addMemberSidebar.emailPlaceholder')}
                />
                {emailError && <p className="text-red-500 text-xs mt-1">{emailError}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('addMemberSidebar.personalMessage') || 'Personal Message'}
                  <span className="ml-1 text-xs font-normal text-gray-400">({t('addMemberSidebar.optional') || 'optional'})</span>
                </label>
                <textarea
                  value={inviteMessage}
                  onChange={(e) => setInviteMessage(e.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary bg-white resize-none"
                  placeholder={t('addMemberSidebar.personalMessagePlaceholder') || 'Write a personal message to the invitee...'}
                />
              </div>

              <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg">
                <span className="text-xs text-gray-500">{t('addMemberSidebar.roleL')}:</span>
                <span className="px-2 py-0.5 bg-primary/10 text-primary rounded text-xs font-medium">
                  {t('addMemberSidebar.standardUser')}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Error banner */}
        {apiError && (
          <div className="mx-6 mb-2 flex items-start gap-2 px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
            </svg>
            <span>{apiError}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center gap-3 px-6 py-4 border-t border-gray-100">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 border border-gray-200 text-gray-600 hover:bg-gray-50 text-sm font-medium rounded-lg transition-colors"
          >
            {t('addMemberSidebar.cancel')}
          </button>

          {mode === 'existing' ? (
            <button
              onClick={handleAddExisting}
              disabled={selectedUsers.length === 0 || isSubmitting}
              className="flex-1 px-4 py-2.5 bg-primary hover:bg-primary/90 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-40"
            >
              {isAdding
                ? 'Adding...'
                : selectedUsers.length > 0
                  ? `${t('addMemberSidebar.addUsers')} (${selectedUsers.length})`
                  : t('addMemberSidebar.selectUsers')}
            </button>
          ) : (
            <button
              onClick={handleSendInvite}
              disabled={!inviteEmail || isSubmitting}
              className="flex-1 px-4 py-2.5 bg-primary hover:bg-primary/90 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-40"
            >
              {isSending
                ? (t('addMemberSidebar.sending') || 'Sending...')
                : (t('addMemberSidebar.sendInvite') || 'Send Invitation')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
