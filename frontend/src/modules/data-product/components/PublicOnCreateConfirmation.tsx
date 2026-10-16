import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

interface PublicOnCreateConfirmationProps {
  /** The name of the product about to be created. */
  name: string;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * Asked before a product is created as public, in both creation flows. A
 * public product can never go back to team only or private, so the user has to
 * say yes to that before the product exists.
 */
const PublicOnCreateConfirmation: React.FC<PublicOnCreateConfirmationProps> = ({
  name,
  onConfirm,
  onClose,
}) => {
  const { t } = useTranslation();
  return (
    <ConfirmationModal
      variant="danger"
      icon={<AlertTriangle className="w-6 h-6" strokeWidth={2.2} />}
      title={t('dataProduct.add.publicConfirm.title')}
      message={t('dataProduct.add.publicConfirm.message', { name })}
      warning={t('dataProduct.add.publicConfirm.warning')}
      confirmLabel={t('dataProduct.add.publicConfirm.confirm')}
      cancelLabel={t('buttons.cancel')}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
};

export default PublicOnCreateConfirmation;
