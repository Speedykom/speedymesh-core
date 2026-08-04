import { useTranslation } from 'react-i18next';
import { AdminSelector, type AdminSelectorResult } from './AdminSelector';

export interface CurrentOrgAdmin {
  id: string;
  fullName: string;
  email?: string;
}

export interface OrgFormFieldsProps {
  orgName: string;
  onOrgNameChange: (v: string) => void;
  orgNameError?: string;
  isLoadingOrg?: boolean;
  currentAdmin?: CurrentOrgAdmin;
  onAdminChange: (result: AdminSelectorResult) => void;
  emailError?: string;
  inviteNote?: string;
  excludeOrgId?: string;
}

export function OrgFormFields({
  orgName,
  onOrgNameChange,
  orgNameError,
  isLoadingOrg,
  currentAdmin,
  onAdminChange,
  emailError,
  inviteNote,
  excludeOrgId,
}: OrgFormFieldsProps) {
  const { t } = useTranslation();

  const initials = (admin: CurrentOrgAdmin) => {
    const parts = admin.fullName.trim().split(' ').filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
          {t('createOrgModal.orgNameLabel')}{' '}
          <span className="text-red-500">*</span>
        </label>
        {isLoadingOrg ? (
          <div className="h-[42px] rounded-lg bg-gray-100 animate-pulse" />
        ) : (
          <input
            type="text"
            value={orgName}
            onChange={(e) => onOrgNameChange(e.target.value)}
            placeholder={t('createOrgModal.orgNamePlaceholder')}
            className="block w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-[14px] text-gray-900 outline-none focus:border-[#56a09a] focus:ring-1 focus:ring-[#56a09a] placeholder-gray-400 shadow-sm transition-shadow"
          />
        )}
        {orgNameError && (
          <p className="text-[12.5px] text-red-500 mt-1.5">{orgNameError}</p>
        )}
      </div>

      {isLoadingOrg ? (
        <div className="space-y-1.5">
          <div className="h-4 w-36 rounded bg-gray-100 animate-pulse" />
          <div className="h-[58px] rounded-xl bg-gray-100 animate-pulse" />
        </div>
      ) : currentAdmin ? (
        <div>
          <label className="block text-[13.5px] font-medium text-gray-700 mb-1.5">
            {t('editOrgSidebar.currentAdminLabel')}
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

      <AdminSelector
        variant="org"
        label={
          currentAdmin
            ? t('editOrgSidebar.changeAdminLabel')
            : t('createOrgModal.selectAdminLabel')
        }
        required={!currentAdmin}
        onChange={onAdminChange}
        emailError={emailError}
        currentAdminId={currentAdmin?.id}
        excludeTeamId={excludeOrgId}
        inviteNote={inviteNote}
      />
    </div>
  );
}
