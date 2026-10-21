import { useTranslation } from 'react-i18next';
import { AdminSelector, type AdminSelectorResult } from './AdminSelector';
import { Avatar } from '@/common/components/ui/Avatar';
import Input from '@/common/components/ui/Input/Input';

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
          <Input
            data-testid="create-org-name-input"
            type="text"
            value={orgName}
            onChange={(e) => onOrgNameChange(e.target.value)}
            placeholder={t('createOrgModal.orgNamePlaceholder')}
            aria-invalid={!!orgNameError}
            aria-describedby={orgNameError ? 'org-name-error' : undefined}
            inputClassName={
              orgNameError
                ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
                : undefined
            }
          />
        )}
        {orgNameError && (
          <p id="org-name-error" className="text-[12.5px] text-red-500 mt-1.5">
            {orgNameError}
          </p>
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

      <div data-testid="create-org-admin-selector">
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
    </div>
  );
}
