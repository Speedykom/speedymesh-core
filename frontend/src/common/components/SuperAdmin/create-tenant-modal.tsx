import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import {
  useCreateSovereignTenantMutation,
  useListSovereignTenantsQuery,
} from '@/modules/tenant-mgmt/tenant-mgmt';
import { useListOrganizationsQuery } from '@/modules/admin/admin';
import { reportGlobalSuccess } from '@/common/utils/globalNotificationStore';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';

interface CreateTenantModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Mode = 'existing' | 'new';

export default function CreateTenantModal({
  isOpen,
  onClose,
}: CreateTenantModalProps) {
  const { t } = useTranslation();

  const [mode, setMode] = useState<Mode>('existing');
  const [selectedOrgName, setSelectedOrgName] = useState('');
  const [newOrgName, setNewOrgName] = useState('');
  const [orgNameError, setOrgNameError] = useState('');
  const [submitError, setSubmitError] = useState('');

  const [createSovereignTenant, { isLoading }] =
    useCreateSovereignTenantMutation();
  const { data: orgsData } = useListOrganizationsQuery() as {
    data?: { organizations: { id: string; name: string }[] };
  };
  const { data: tenants } = useListSovereignTenantsQuery();

  const provisionedOrgNames = new Set(
    (tenants ?? []).map((tenant) => tenant.org_name)
  );
  const availableOrgs = (orgsData?.organizations ?? []).filter(
    (org) => !provisionedOrgNames.has(org.name)
  );

  useEffect(() => {
    if (isOpen && availableOrgs.length === 0) {
      setMode('new');
    }
  }, [isOpen, availableOrgs.length]);

  const orgName = mode === 'existing' ? selectedOrgName : newOrgName.trim();

  const reset = () => {
    setMode(availableOrgs.length === 0 ? 'new' : 'existing');
    setSelectedOrgName('');
    setNewOrgName('');
    setOrgNameError('');
    setSubmitError('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSubmit = async () => {
    if (!orgName) {
      setOrgNameError(
        mode === 'existing'
          ? t('sovereignTenants.createModal.orgNameRequired')
          : t('sovereignTenants.createModal.newOrgNameRequired')
      );
      return;
    }
    setOrgNameError('');
    setSubmitError('');

    try {
      await createSovereignTenant({ org_name: orgName }).unwrap();
      reportGlobalSuccess(
        'sovereign-tenant-created',
        t('sovereignTenants.createModal.successMessage')
      );
      reset();
      onClose();
    } catch (err: any) {
      if (err?.status === 409) {
        setOrgNameError(t('sovereignTenants.createModal.orgNameAlreadyExists'));
        return;
      }
      setSubmitError(t('sovereignTenants.createModal.errorMessage'));
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div
        className="fixed inset-0 bg-black/50 z-[10000]"
        onClick={handleClose}
      />

      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[10001] bg-white rounded-[16px] shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.25)] w-full max-w-[480px] overflow-hidden flex flex-col">
        <div className="flex items-start justify-between px-6 pt-6 pb-6 border-b border-tremor-border">
          <div className="flex flex-col gap-1">
            <h2 className="text-[20px] leading-7 font-normal text-tremor-content-strong">
              {t('sovereignTenants.createModal.title')}
            </h2>
            <p className="text-[14px] leading-5 font-normal text-tremor-content">
              {t('sovereignTenants.createModal.subtitle')}
            </p>
          </div>
          <button
            onClick={handleClose}
            className="ml-3 p-1 rounded-lg hover:bg-gray-100 transition-colors flex-shrink-0"
          >
            <X className="w-5 h-5 text-tremor-content" />
          </button>
        </div>

        <div className="flex flex-col gap-6 px-6 py-6">
          <div className="flex gap-2 p-1 bg-gray-100 rounded-[10px]">
            <button
              type="button"
              onClick={() => {
                setMode('existing');
                setOrgNameError('');
              }}
              disabled={availableOrgs.length === 0}
              className={`flex-1 py-2 rounded-[8px] text-[13.5px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                mode === 'existing'
                  ? 'bg-white text-tremor-content-strong shadow-sm'
                  : 'text-tremor-content hover:text-tremor-content-strong'
              }`}
            >
              {t('sovereignTenants.createModal.modeExisting')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('new');
                setOrgNameError('');
              }}
              className={`flex-1 py-2 rounded-[8px] text-[13.5px] font-medium transition-colors ${
                mode === 'new'
                  ? 'bg-white text-tremor-content-strong shadow-sm'
                  : 'text-tremor-content hover:text-tremor-content-strong'
              }`}
            >
              {t('sovereignTenants.createModal.modeNew')}
            </button>
          </div>

          {mode === 'existing' ? (
            <div className="flex flex-col gap-2">
              <label className="text-[14px] leading-5 text-tremor-content-strong">
                {t('sovereignTenants.createModal.orgNameLabel')}{' '}
                <span className="text-red-500">*</span>
              </label>
              {availableOrgs.length === 0 ? (
                <p className="text-[13px] text-tremor-content leading-5">
                  {t('sovereignTenants.createModal.noAvailableOrgs')}
                </p>
              ) : (
                <>
                  <select
                    value={selectedOrgName}
                    onChange={(e) => {
                      setSelectedOrgName(e.target.value);
                      setOrgNameError('');
                    }}
                    className="w-full px-[16px] py-[13px] border border-tremor-border rounded-[10px] text-[14px] text-tremor-content-strong outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-colors bg-white"
                  >
                    <option value="">
                      {t('sovereignTenants.createModal.orgNamePlaceholder')}
                    </option>
                    {availableOrgs.map((org) => (
                      <option key={org.id} value={org.name}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[12.5px] text-tremor-content">
                    {t('sovereignTenants.createModal.orgNameHelp')}
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <label className="text-[14px] leading-5 text-tremor-content-strong">
                {t('sovereignTenants.createModal.newOrgNameLabel')}{' '}
                <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={newOrgName}
                onChange={(e) => {
                  setNewOrgName(e.target.value);
                  setOrgNameError('');
                }}
                placeholder={t(
                  'sovereignTenants.createModal.newOrgNamePlaceholder'
                )}
                autoFocus
                className="w-full px-[16px] py-[13px] border border-tremor-border rounded-[10px] text-[14px] text-tremor-content-strong placeholder-ink/45 outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-colors"
              />
              <p className="text-[12.5px] text-tremor-content">
                {t('sovereignTenants.createModal.newOrgNameHelp')}
              </p>
            </div>
          )}

          {orgNameError && (
            <span className="text-[13px] text-red-500 -mt-4">
              {orgNameError}
            </span>
          )}

          {submitError && (
            <InlineAlert
              variant="error"
              message={submitError}
              data-testid="create-tenant-modal-error"
            />
          )}

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={handleClose}
              disabled={isLoading}
              className="flex-1 h-[46px] border border-tremor-border rounded-[10px] text-[14px] text-tremor-content hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              {t('sovereignTenants.createModal.cancelBtn')}
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isLoading}
              className="flex-1 h-[46px] bg-accent hover:bg-accent-hover text-white text-[14px] rounded-[10px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading
                ? t('sovereignTenants.createModal.creatingBtn')
                : t('sovereignTenants.createModal.createBtn')}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
