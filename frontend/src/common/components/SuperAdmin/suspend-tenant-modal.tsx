import { ShieldOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSuspendSovereignTenantMutation } from '@/modules/tenant-mgmt/tenant-mgmt';
import type { SovereignTenant } from '@/modules/tenant-mgmt/interface';
import {
  reportGlobalSuccess,
  reportGlobalError,
} from '@/common/utils/globalNotificationStore';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

interface SuspendTenantModalProps {
  tenant: SovereignTenant | null;
  onClose: () => void;
}

export default function SuspendTenantModal({
  tenant,
  onClose,
}: SuspendTenantModalProps) {
  const { t } = useTranslation();
  const [suspendSovereignTenant] = useSuspendSovereignTenantMutation();

  if (!tenant) return null;

  const orgName = tenant.org_name;
  const confirmWord = t('sovereignTenants.suspendModal.confirmWord');

  async function handleConfirm() {
    try {
      await suspendSovereignTenant(tenant!.id).unwrap();
      reportGlobalSuccess(
        'sovereign-tenant-suspended',
        t('sovereignTenants.suspendModal.successMessage')
      );
      onClose();
    } catch {
      reportGlobalError(
        'sovereign-tenant-suspend-failed',
        t('sovereignTenants.suspendModal.errorMessage')
      );
    }
  }

  return (
    <ConfirmationModal
      variant="danger"
      icon={<ShieldOff className="w-6 h-6" strokeWidth={2.2} />}
      title={t('sovereignTenants.suspendModal.title')}
      message={
        <>
          <span className="font-semibold text-gray-900">
            &quot;{orgName}&quot;
          </span>{' '}
          {t('sovereignTenants.suspendModal.warning')}{' '}
          {t('sovereignTenants.suspendModal.cannotUndo')}
        </>
      }
      requireConfirmationText={confirmWord}
      confirmationPrompt={
        <>
          {t('sovereignTenants.suspendModal.typeToConfirm')}{' '}
          <span className="font-semibold text-gray-700">
            &quot;{confirmWord}&quot;
          </span>{' '}
          {t('sovereignTenants.suspendModal.toConfirm')}
        </>
      }
      confirmationPlaceholder={confirmWord}
      confirmationMismatch={t('sovereignTenants.suspendModal.nameMismatch')}
      cancelLabel={t('sovereignTenants.suspendModal.cancelButton')}
      confirmLabel={t('sovereignTenants.suspendModal.suspendButton')}
      onConfirm={handleConfirm}
      closeOnConfirm={false}
      onClose={onClose}
    />
  );
}
