import {
  useListTeamQuery,
  useListUsersWithTeamRolesQuery,
  useUpdateTeamMutation,
  useSendInvitationMutation,
} from '@/modules/admin/admin';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, ChevronDown, Search } from 'lucide-react';
import { toast } from 'react-toastify';

type AdminMode = 'invite' | 'existing';

interface User {
  id: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  enabled?: boolean;
  team?: { id: string | null; name: string } | null;
}

interface CurrentAdmin {
  id: string;
  username: string;
  email: string;
  fullName: string;
}

export default function EditTeamModal({
  isOpen,
  onClose,
  selectedTeam,
}: {
  isOpen: boolean;
  onClose: () => void;
  selectedTeam: string | null;
}) {
  const { t } = useTranslation();
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [updateTeam, { isLoading: isUpdating }] = useUpdateTeamMutation();
  const [sendInvitation, { isLoading: isSending }] = useSendInvitationMutation();

  const { data: teamData, isLoading: isTeamLoading } = useListTeamQuery(
    selectedTeam ?? '',
    { skip: !selectedTeam || !isOpen }
  );
  // Same source as the create-team flow: only team admins not assigned to any team.
  const { data: usersResponse, isLoading: isUsersLoading } =
    useListUsersWithTeamRolesQuery();
  const users = useMemo(() => usersResponse?.users || [], [usersResponse]);

  const currentAdmin: CurrentAdmin | undefined = useMemo(() => {
    const ta = teamData?.team?.attributes?.team_admin;
    if (ta && ta.length >= 4 && ta[3]) {
      return { fullName: ta[0], username: ta[1], email: ta[2], id: ta[3] };
    }
    return undefined;
  }, [teamData]);
  const hasAdmin = !!currentAdmin;

  const [teamName, setTeamName] = useState('');
  const [teamNameError, setTeamNameError] = useState('');
  const [adminMode, setAdminMode] = useState<AdminMode | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteEmailError, setInviteEmailError] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteLang, setInviteLang] = useState<'EN' | 'FR'>('EN');

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUsername, setSelectedUsername] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isOpen) requestAnimationFrame(() => setVisible(true));
    else setVisible(false);
  }, [isOpen]);

  useEffect(() => {
    if (teamData?.team && isOpen) setTeamName(teamData.team.name ?? '');
  }, [teamData, isOpen, selectedTeam]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const reset = () => {
    setTeamNameError('');
    setAdminMode(null);
    setInviteEmail('');
    setInviteEmailError('');
    setInviteMessage('');
    setInviteLang('EN');
    setSelectedUserId(null);
    setSelectedUsername('');
    setSearchQuery('');
    setDropdownOpen(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const filteredUsers = useMemo<User[]>(() => {
    const q = searchQuery.toLowerCase();
    // The endpoint already returns only unassigned team admins; just apply
    // the search and exclude the team's current admin.
    return (users as User[]).filter(
      (u) =>
        u.id !== currentAdmin?.id &&
        (u.username?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q))
    );
  }, [users, searchQuery, currentAdmin]);

  const handleSubmit = async () => {
    const trimmed = teamName.trim();
    if (!trimmed) {
      setTeamNameError(t('editTeamSidebar.teamNameRequired'));
      return;
    }
    if (trimmed.length < 3) {
      setTeamNameError(t('editTeamSidebar.teamNameMinLength', { minLength: 3 }));
      return;
    }
    setTeamNameError('');

    if (adminMode === 'invite') {
      if (!inviteEmail.trim()) {
        setInviteEmailError(t('createOrgModal.emailRequired'));
        return;
      }
      setInviteEmailError('');

      // Keep the current admin (and apply the rename) until the invite is accepted.
      if (hasAdmin) {
        try {
          await updateTeam({
            id: selectedTeam ?? '',
            body: { new_team_name: trimmed, new_admin_id: currentAdmin!.id },
          }).unwrap();
        } catch (err: any) {
          const msg: string = (err?.data?.error ?? '').toLowerCase();
          toast.error(
            msg.includes('already exists')
              ? t('editTeamSidebar.teamNameExists')
              : t('editTeamSidebar.errorMessage')
          );
          return;
        }
      }

      try {
        await sendInvitation({
          email: inviteEmail.trim(),
          role: 'team_admin',
          target_id: selectedTeam ?? undefined,
          lang: inviteLang,
          ...(inviteMessage.trim() ? { message: inviteMessage.trim() } : {}),
        }).unwrap();
        toast.success(t('editTeamSidebar.successMessageWithInvite'));
      } catch (err: any) {
        const errorMsg: string = err?.data?.error?.toLowerCase() ?? '';
        toast.warning(
          errorMsg.includes('pending')
            ? t('createOrgModal.orgCreatedInvitePending')
            : err?.status === 409
              ? t('createOrgModal.orgCreatedInviteEmailExists')
              : t('createOrgModal.orgCreatedInviteFailed')
        );
      }
      handleClose();
      return;
    }

    if (adminMode === 'existing') {
      if (!selectedUserId) return;
      try {
        await updateTeam({
          id: selectedTeam ?? '',
          body: { new_team_name: trimmed, new_admin_id: selectedUserId },
        }).unwrap();
        toast.success(t('editTeamSidebar.successMessage'));
        handleClose();
      } catch (err: any) {
        const lower: string = (err?.data?.error ?? '').toLowerCase();
        toast.error(
          lower.includes('already exists')
            ? t('editTeamSidebar.teamNameExists')
            : lower.includes('already a team')
              ? t('editTeamSidebar.adminAlreadyOwnsTeam')
              : t('editTeamSidebar.errorMessage')
        );
      }
      return;
    }

    // No admin change: rename only (keep current admin if any).
    try {
      await updateTeam({
        id: selectedTeam ?? '',
        body: {
          new_team_name: trimmed,
          ...(hasAdmin ? { new_admin_id: currentAdmin!.id } : {}),
        },
      }).unwrap();
      toast.success(t('editTeamSidebar.successMessage'));
      handleClose();
    } catch (err: any) {
      const msg: string = (err?.data?.error ?? '').toLowerCase();
      toast.error(
        msg.includes('already exists')
          ? t('editTeamSidebar.teamNameExists')
          : t('editTeamSidebar.errorMessage')
      );
    }
  };

  const isLoading = isUpdating || isSending;
  const submitDisabled =
    isLoading ||
    !teamName.trim() ||
    (adminMode === 'existing' && !selectedUserId);

  if (!isOpen) return null;

  const initials = (a: CurrentAdmin) => {
    const parts = a.fullName.trim().split(' ').filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
  };

  return (
    <div
      className={`fixed inset-0 z-[10000] flex items-center justify-center px-4 py-6 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={handleClose} />

      {/* Modal */}
      <div
        className={`relative bg-white rounded-2xl shadow-xl w-full max-w-[500px] max-h-full flex flex-col transition-transform duration-200 ${visible ? 'translate-y-0' : 'translate-y-3'}`}
      >
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-gray-100 rounded-t-2xl bg-white flex-shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-[18px] font-semibold text-gray-900 leading-tight">
                {t('editTeamSidebar.editTeamLabel')}
              </h2>
              <p className="text-[13.5px] text-gray-500 mt-1">
                {t('editTeamSidebar.editTeamText')}
              </p>
            </div>
            <button
              onClick={handleClose}
              className="text-gray-400 hover:text-gray-600 transition-colors mt-0.5 flex-shrink-0"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4 overflow-y-auto flex-1 min-h-0">
          {/* Team Name */}
          <div>
            <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
              {t('editTeamSidebar.teamName')} <span className="text-red-500">*</span>
            </label>
            {isTeamLoading ? (
              <div className="h-[42px] rounded-lg bg-gray-100 animate-pulse" />
            ) : (
              <input
                type="text"
                value={teamName}
                onChange={(e) => {
                  setTeamName(e.target.value);
                  setTeamNameError('');
                }}
                placeholder={t('editTeamSidebar.teamName')}
                className="block w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow"
              />
            )}
            {teamNameError && (
              <p className="text-[12.5px] text-red-500 mt-1.5">{teamNameError}</p>
            )}
          </div>

          {/* Current Admin */}
          {hasAdmin && (
            <div>
              <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
                {t('editTeamSidebar.currentAdminLabel')}
              </label>
              <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 flex items-center gap-3">
                <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 text-[12px] font-semibold flex-shrink-0">
                  {initials(currentAdmin!)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] font-semibold text-blue-700 truncate">
                    {currentAdmin!.fullName}
                  </p>
                  <p className="text-[13px] text-blue-500 truncate">{currentAdmin!.email}</p>
                </div>
              </div>
            </div>
          )}

          {/* Change / Assign Admin */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[13.5px] font-medium text-gray-700">
                {hasAdmin
                  ? t('editTeamSidebar.changeAdminLabel')
                  : t('editTeamSidebar.assignAdminLabel')}
                {!hasAdmin && <span className="text-red-500 ml-1">*</span>}
              </label>
              {adminMode && (
                <button
                  type="button"
                  onClick={() => {
                    setAdminMode(null);
                    setInviteEmail('');
                    setInviteEmailError('');
                    setInviteMessage('');
                    setSelectedUserId(null);
                    setSelectedUsername('');
                  }}
                  className="text-[12.5px] text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {t('editTeamSidebar.cancelChange')}
                </button>
              )}
            </div>

            {adminMode === null && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAdminMode('invite')}
                  className="flex-1 py-2 rounded-lg border border-gray-200 text-[13.5px] font-medium text-gray-600 hover:border-[#5ca69e] hover:text-[#5ca69e] transition-colors"
                >
                  {t('editTeamSidebar.inviteNewAdmin')}
                </button>
                <button
                  type="button"
                  onClick={() => setAdminMode('existing')}
                  className="flex-1 py-2 rounded-lg border border-gray-200 text-[13.5px] font-medium text-gray-600 hover:border-[#5ca69e] hover:text-[#5ca69e] transition-colors"
                >
                  {t('editTeamSidebar.selectExistingUser')}
                </button>
              </div>
            )}

            {adminMode === 'invite' && (
              <div className="space-y-3 p-4 border border-gray-200 rounded-xl bg-gray-50">
                {/* Email */}
                <div>
                  <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
                    {t('usersView.inviteModal.emailLabel')} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect width="20" height="16" x="2" y="4" rx="2" />
                        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                      </svg>
                    </div>
                    <input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => {
                        setInviteEmail(e.target.value);
                        setInviteEmailError('');
                      }}
                      placeholder={t('usersView.inviteModal.emailPlaceholder')}
                      className="block w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow"
                    />
                  </div>
                  {inviteEmailError && (
                    <p className="text-[12.5px] text-red-500 mt-1.5">{inviteEmailError}</p>
                  )}
                </div>

                {/* Message */}
                <div>
                  <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
                    {t('usersView.inviteModal.messageLabel')}{' '}
                    <span className="text-gray-400 text-[12px] font-normal">
                      {t('usersView.inviteModal.optional')}
                    </span>
                  </label>
                  <textarea
                    value={inviteMessage}
                    onChange={(e) => setInviteMessage(e.target.value.slice(0, 300))}
                    placeholder={t('usersView.inviteModal.messagePlaceholder')}
                    rows={3}
                    className="block w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow resize-none"
                  />
                  <p className="text-[12px] text-gray-400 mt-1">
                    {t('usersView.inviteModal.characters', { count: inviteMessage.length, max: 300 })}
                  </p>
                </div>

                {/* Language */}
                <div>
                  <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
                    {t('usersView.inviteModal.langLabel')}
                  </label>
                  <div className="flex gap-2">
                    {(['EN', 'FR'] as const).map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setInviteLang(l)}
                        className={`flex-1 py-2 rounded-lg border text-[13.5px] font-medium transition-colors ${
                          inviteLang === l
                            ? 'bg-[#5ca69e] border-[#5ca69e] text-white shadow-sm'
                            : 'bg-white border-gray-200 text-gray-600 hover:border-[#5ca69e] hover:text-[#5ca69e]'
                        }`}
                      >
                        {l === 'EN' ? t('usersView.inviteModal.langEN') : t('usersView.inviteModal.langFR')}
                      </button>
                    ))}
                  </div>
                </div>

                {hasAdmin && (
                  <p className="text-[12.5px] text-gray-400 leading-relaxed">
                    {t('editTeamSidebar.inviteNote')}
                  </p>
                )}
              </div>
            )}

            {adminMode === 'existing' && (
              <div ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => {
                    setDropdownOpen((v) => !v);
                    setSearchQuery('');
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] shadow-sm outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] hover:border-gray-300 transition-colors"
                >
                  <span className={selectedUsername ? 'text-gray-900' : 'text-gray-400'}>
                    {selectedUsername || t('editTeamSidebar.selectUser')}
                  </span>
                  <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {dropdownOpen && (
                  <div className="mt-1 border border-gray-200 rounded-xl bg-white overflow-hidden shadow-sm">
                    <div className="px-3 py-2 border-b border-gray-100">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                          autoFocus
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={t('editTeamSidebar.searchUsers')}
                          className="w-full pl-9 pr-3 py-2 text-[14px] text-gray-900 placeholder-gray-400 border border-gray-200 rounded-lg outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e]"
                        />
                      </div>
                    </div>
                    <ul className="max-h-52 overflow-y-auto divide-y divide-gray-50">
                      {isUsersLoading ? (
                        <li className="px-4 py-3 text-[13.5px] text-gray-500">
                          {t('editTeamSidebar.loading')}
                        </li>
                      ) : filteredUsers.length > 0 ? (
                        filteredUsers.map((user) => {
                          const assignedTeam =
                            user.team?.id && user.team.id !== selectedTeam
                              ? user.team.name
                              : undefined;
                          return (
                            <li
                              key={user.id}
                              onClick={() => {
                                setSelectedUserId(user.id);
                                setSelectedUsername(user.username ?? '');
                                setSearchQuery('');
                                setDropdownOpen(false);
                              }}
                              className={`px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors ${
                                user.id === selectedUserId ? 'bg-[#eff6f5]' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className={`text-[13.5px] truncate ${user.id === selectedUserId ? 'text-[#5ca69e] font-medium' : 'text-gray-900'}`}>
                                    {user.username}
                                  </span>
                                  {user.enabled === false && (
                                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 flex-shrink-0">
                                      {t('editTeamSidebar.disabled')}
                                    </span>
                                  )}
                                </div>
                                {assignedTeam ? (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex-shrink-0 whitespace-nowrap">
                                    {t('editTeamSidebar.adminOf', { team: assignedTeam })}
                                  </span>
                                ) : (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex-shrink-0">
                                    {t('editTeamSidebar.available')}
                                  </span>
                                )}
                              </div>
                              {user.email && (
                                <div className="text-[12px] text-gray-400 mt-0.5">{user.email}</div>
                              )}
                            </li>
                          );
                        })
                      ) : (
                        <li className="px-4 py-3 text-[13.5px] text-gray-500">
                          {t('editTeamSidebar.noUsersFound')}
                        </li>
                      )}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 pb-6 pt-4 border-t border-gray-100 flex items-center justify-end gap-3 rounded-b-2xl bg-white flex-shrink-0">
          <button
            onClick={handleClose}
            disabled={isLoading}
            className="px-5 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            {t('createTeamModal.cancelBtn')}
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitDisabled}
            className="px-5 py-2.5 rounded-lg bg-[#5ca69e] hover:bg-[#4f928a] text-white text-[14px] font-medium transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? t('editTeamSidebar.updatingBtn') : t('editTeamSidebar.updateBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
