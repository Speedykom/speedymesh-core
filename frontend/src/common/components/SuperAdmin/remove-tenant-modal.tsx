import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRemoveSovereignTenantMutation } from '@/modules/tenant-mgmt/tenant-mgmt';
import type { SovereignTenant } from '@/modules/tenant-mgmt/interface';
import {
  reportGlobalSuccess,
  reportGlobalError,
} from '@/common/utils/globalNotificationStore';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

interface RemoveTenantModalProps {
  tenant: SovereignTenant | null;
  onClose: () => void;
}

export default function RemoveTenantModal({
  tenant,
  onClose,
}: RemoveTenantModalProps) {
  const { t } = useTranslation();
  const [removeSovereignTenant] = useRemoveSovereignTenantMutation();

  if (!tenant) return null;

  const orgName = tenant.org_name;
  const confirmWord = t('sovereignTenants.removeModal.confirmWord');

  async function handleConfirm() {
    try {
      await removeSovereignTenant(tenant!.id).unwrap();
      reportGlobalSuccess(
        'sovereign-tenant-removed',
        t('sovereignTenants.removeModal.successMessage')
      );
      onClose();
    } catch {
      reportGlobalError(
        'sovereign-tenant-remove-failed',
        t('sovereignTenants.removeModal.errorMessage')
      );
    }
  }

  return (
    <ConfirmationModal
      variant="danger"
      icon={<Trash2 className="w-6 h-6" strokeWidth={2.2} />}
      title={t('sovereignTenants.removeModal.title')}
      message={
        <>
          <span className="font-semibold text-gray-900">
            &quot;{orgName}&quot;
          </span>{' '}
          {t('sovereignTenants.removeModal.warning')}{' '}
          {t('sovereignTenants.removeModal.cannotUndo')}
        </>
      }
      requireConfirmationText={confirmWord}
      confirmationPrompt={
        <>
          {t('sovereignTenants.removeModal.typeToConfirm')}{' '}
          <span className="font-semibold text-gray-700">
            &quot;{confirmWord}&quot;
          </span>{' '}
          {t('sovereignTenants.removeModal.toConfirm')}
        </>
      }
      confirmationPlaceholder={confirmWord}
      confirmationMismatch={t('sovereignTenants.removeModal.nameMismatch')}
      cancelLabel={t('sovereignTenants.removeModal.cancelButton')}
      confirmLabel={t('sovereignTenants.removeModal.removeButton')}
      onConfirm={handleConfirm}
      closeOnConfirm={false}
      onClose={onClose}
    />
  );
}
