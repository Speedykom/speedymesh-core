import { useTranslation } from 'react-i18next';
import { AdminSelector, type AdminSelectorResult } from './AdminSelector';
import { Avatar } from '@/common/components/ui/Avatar';
import Input from '@/common/components/ui/Input/Input';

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
          <Input
            type="text"
            value={teamName}
            onChange={(e) => onTeamNameChange(e.target.value)}
            placeholder={t('createTeamModal.teamNamePlaceholder')}
            data-testid="team-name-input"
            aria-invalid={!!teamNameError}
            aria-describedby={teamNameError ? 'team-name-error' : undefined}
            inputClassName={
              teamNameError
                ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
                : undefined
            }
          />
        )}
        {teamNameError && (
          <p id="team-name-error" className="text-[12.5px] text-red-500 mt-1.5">
            {teamNameError}
          </p>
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
            <Avatar name={currentAdmin.fullName} size="sm" />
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
      <div data-testid="team-admin-selector">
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
    </div>
  );
}
