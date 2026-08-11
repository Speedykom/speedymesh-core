import { useTranslation } from 'react-i18next';
import { AdminSelector, type AdminSelectorResult } from './AdminSelector';

export interface CurrentAdmin {
  id: string;
  fullName: string;
  email?: string;
}

export interface TeamFormFieldsProps {
  teamName: string;
  onTeamNameChange: (v: string) => void;
  teamNameError?: string;
  isLoadingTeam?: boolean;
  currentAdmin?: CurrentAdmin;
  onAdminChange: (result: AdminSelectorResult) => void;
  emailError?: string;
  showPendingBanner?: boolean;
  pendingBannerTitle?: string;
  pendingBannerDesc?: string;
  inviteNote?: string;
  excludeTeamId?: string;
  onlyUnassigned?: boolean;
}

export function TeamFormFields({
  teamName,
  onTeamNameChange,
  teamNameError,
  isLoadingTeam,
  currentAdmin,
  onAdminChange,
  emailError,
  showPendingBanner,
  pendingBannerTitle,
  pendingBannerDesc,
  inviteNote,
  excludeTeamId,
  onlyUnassigned,
}: TeamFormFieldsProps) {
  const { t } = useTranslation();

  const initials = (admin: CurrentAdmin) => {
    const parts = admin.fullName.trim().split(' ').filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
  };

  return (
    <div className="space-y-4">
      {/* Team Name */}
      <div>
        <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
          {t('createTeamModal.teamNameLabel')}{' '}
          <span className="text-red-500">*</span>
        </label>
        {isLoadingTeam ? (
          <div className="h-[42px] rounded-lg bg-gray-100 animate-pulse" />
        ) : (
          <input
            type="text"
            value={teamName}
            onChange={(e) => onTeamNameChange(e.target.value)}
            placeholder={t('createTeamModal.teamNamePlaceholder')}
            className="block w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#5ca69e] focus:ring-1 focus:ring-[#5ca69e] placeholder-gray-400 shadow-sm transition-shadow"
          />
        )}
        {teamNameError && (
          <p className="text-[12.5px] text-red-500 mt-1.5">{teamNameError}</p>
        )}
      </div>

      {/* Current Admin (edit mode) */}
      {isLoadingTeam ? (
        <div className="space-y-1.5">
          <div className="h-4 w-36 rounded bg-gray-100 animate-pulse" />
          <div className="h-[58px] rounded-xl bg-gray-100 animate-pulse" />
        </div>
      ) : currentAdmin ? (
        <div>
          <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
            {t('editTeamSidebar.currentAdminLabel')}
          </label>
          <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 flex items-center gap-3">
            <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 text-[12px] font-semibold flex-shrink-0">
              {initials(currentAdmin)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13.5px] font-semibold text-blue-700 truncate">
                {currentAdmin.fullName}
              </p>
              {currentAdmin.email && (
                <p className="text-[13px] text-blue-500 truncate">
                  {currentAdmin.email}
                </p>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Admin assignment */}
      <AdminSelector
        variant="team"
        label={
          currentAdmin
            ? t('editTeamSidebar.changeAdminLabel')
            : t('createTeamModal.selectAdminLabel')
        }
        required={!currentAdmin}
        onChange={onAdminChange}
        emailError={emailError}
        currentAdminId={currentAdmin?.id}
        excludeTeamId={excludeTeamId}
        onlyUnassigned={onlyUnassigned}
        showPendingBanner={showPendingBanner}
        pendingBannerTitle={pendingBannerTitle}
        pendingBannerDesc={pendingBannerDesc}
        inviteNote={inviteNote}
      />
    </div>
  );
}
