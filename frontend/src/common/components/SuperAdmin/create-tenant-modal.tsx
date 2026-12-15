import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Plus } from 'lucide-react';
import {
  useCreateSovereignTenantMutation,
  useListSovereignTenantsQuery,
} from '@/modules/tenant-mgmt/tenant-mgmt';
import { useListOrganizationsQuery } from '@/modules/admin/admin';
import { reportGlobalError } from '@/common/utils/globalNotificationStore';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Input from '@/common/components/ui/Input/Input';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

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
  const [didDomain, setDidDomain] = useState('');
  const [didDomainError, setDidDomainError] = useState('');
  const [successOrgName, setSuccessOrgName] = useState<string | null>(null);

  const [createSovereignTenant, { isLoading }] =
    useCreateSovereignTenantMutation();
  const { data: orgsData } = useListOrganizationsQuery() as {
    data?: { organizations: { id: string; name: string }[] };
  };
  const { data: tenants } = useListSovereignTenantsQuery();

  // Compare names in any case.
  const provisionedOrgNames = new Set(
    (tenants ?? []).map((tenant) => tenant.org_name.toLowerCase())
  );
  const availableOrgs = (orgsData?.organizations ?? []).filter(
    (org) => !provisionedOrgNames.has(org.name.toLowerCase())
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
    setDidDomain('');
    setDidDomainError('');
    setSuccessOrgName(null);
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

    try {
      const domain = didDomain.trim();
      await createSovereignTenant({
        org_name: orgName,
        ...(domain ? { did_domain: domain } : {}),
      }).unwrap();
      setSuccessOrgName(orgName);
    } catch (err: any) {
      if (err?.status === 400 && didDomain.trim()) {
        setDidDomainError(t('sovereignTenants.createModal.didDomainInvalid'));
        return;
      }
      if (
        err?.status === 409 &&
        didDomain.trim() &&
        err?.data?.error?.includes('did_domain')
      ) {
        setDidDomainError(t('sovereignTenants.createModal.didDomainTaken'));
        return;
      }
      if (err?.status === 409) {
        setOrgNameError(t('sovereignTenants.createModal.orgNameAlreadyExists'));
        return;
      }
      reportGlobalError(
        'sovereign-tenant-create-failed',
        t('sovereignTenants.createModal.errorMessage')
      );
    }
  };

  if (successOrgName) {
    return (
      <ConfirmationModal
        variant="success"
        solidIcon
        title={t('sovereignTenants.createModal.successTitle')}
        message={t('sovereignTenants.createModal.successMessage')}
        detail={successOrgName}
        confirmLabel={t('buttons.close')}
        onClose={() => {
          reset();
          onClose();
        }}
      />
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('sovereignTenants.createModal.title')}
      subtitle={t('sovereignTenants.createModal.subtitle')}
      maxWidth="600px"
      footer={
        <>
          <Button
            variant="neutral"
            size="lg"
            onClick={handleClose}
            disabled={isLoading}
          >
            {t('sovereignTenants.createModal.cancelBtn')}
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={handleSubmit}
            disabled={isLoading}
          >
            {isLoading
              ? t('sovereignTenants.createModal.creatingBtn')
              : t('sovereignTenants.createModal.createBtn')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              {
                id: 'existing' as const,
                Icon: Building2,
                label: t('sovereignTenants.createModal.modeExisting'),
                sub:
                  availableOrgs.length === 0
                    ? t('sovereignTenants.createModal.noAvailableOrgs')
                    : t('sovereignTenants.createModal.modeExistingDesc'),
                disabled: availableOrgs.length === 0,
              },
              {
                id: 'new' as const,
                Icon: Plus,
                label: t('sovereignTenants.createModal.modeNew'),
                sub: t('sovereignTenants.createModal.modeNewDesc'),
                disabled: false,
              },
            ] as const
          ).map(({ id, Icon, label, sub, disabled }) => (
            <button
              key={id}
              type="button"
              disabled={disabled}
              aria-pressed={mode === id}
              onClick={() => {
                setMode(id);
                setOrgNameError('');
              }}
              data-testid={`create-tenant-mode-${id}`}
              className={`flex items-start gap-2.5 p-3 rounded-[10px] border-2 text-left transition-all duration-150 ${
                mode === id
                  ? 'border-primary bg-primary/5'
                  : 'border-hairline bg-white hover:border-primary/40 hover:bg-neutral-50'
              } ${disabled ? 'opacity-60 cursor-not-allowed hover:border-hairline hover:bg-white' : ''}`}
            >
              <div
                className={`mt-0.5 flex-shrink-0 w-7 h-7 rounded-[8px] flex items-center justify-center ${
                  mode === id
                    ? 'bg-primary/15 text-primary'
                    : 'bg-gray-100 text-muted'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <p
                  className={`text-[13px] font-semibold leading-5 ${
                    mode === id ? 'text-primary' : 'text-ink'
                  }`}
                >
                  {label}
                </p>
                <p className="text-[11px] text-muted leading-4 mt-0.5">{sub}</p>
              </div>
            </button>
          ))}
        </div>

        {mode === 'existing' ? (
          <div className="flex flex-col gap-2">
            <label className="block text-[13.5px] font-medium text-gray-700">
              {t('sovereignTenants.createModal.orgNameLabel')}
              <span className="text-red-500 ml-1">*</span>
            </label>
            {availableOrgs.length === 0 ? (
              <p className="text-[13px] text-gray-500 leading-5">
                {t('sovereignTenants.createModal.noAvailableOrgs')}
              </p>
            ) : (
              <>
                <Dropdown
                  options={availableOrgs.map((org) => ({
                    value: org.name,
                    label: org.name,
                  }))}
                  value={selectedOrgName || null}
                  onChange={(value) => {
                    setSelectedOrgName(value);
                    setOrgNameError('');
                  }}
                  placeholder={t(
                    'sovereignTenants.createModal.orgNamePlaceholder'
                  )}
                  searchable
                />
                <p className="text-[12.5px] text-gray-500">
                  {t('sovereignTenants.createModal.orgNameHelp')}
                </p>
              </>
            )}
          </div>
        ) : (
          <Input
            type="text"
            label={t('sovereignTenants.createModal.newOrgNameLabel')}
            required
            value={newOrgName}
            onChange={(e) => {
              setNewOrgName(e.target.value);
              setOrgNameError('');
            }}
            placeholder={t(
              'sovereignTenants.createModal.newOrgNamePlaceholder'
            )}
            hint={t('sovereignTenants.createModal.newOrgNameHelp')}
            error={orgNameError || undefined}
            autoFocus
          />
        )}

        <Input
          type="text"
          label={t('sovereignTenants.createModal.didDomainLabel')}
          value={didDomain}
          onChange={(e) => {
            setDidDomain(e.target.value);
            setDidDomainError('');
          }}
          placeholder={t('sovereignTenants.createModal.didDomainPlaceholder')}
          hint={t('sovereignTenants.createModal.didDomainHelp')}
          error={didDomainError || undefined}
        />

        {mode === 'existing' && orgNameError && (
          <span className="text-[12px] text-red-500 -mt-4">{orgNameError}</span>
        )}
      </div>
    </Modal>
  );
}
