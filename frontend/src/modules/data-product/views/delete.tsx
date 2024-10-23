import { useTranslation } from 'react-i18next';
import { Button, TextInput } from '@tremor/react';
import { useState } from 'react';
import { useDeleteDataProductMutation } from '../data-product';
import { toast } from 'react-toastify';
import router from 'next/router';

interface ModalProps {
  handleCancel: () => void;
  hideModal: () => void;
  productId: string;
}
export const Delete = ({ handleCancel, hideModal, productId }: ModalProps) => {
  const { t } = useTranslation();
  const [confirmationText, setConfirmationText] = useState('');
  const [deleteDataProduct] = useDeleteDataProductMutation();
  const handleOk = (productId: string) => {
    deleteDataProduct(productId).then((res: any) => {
      if (res.error) {
        toast.error(`${t('deleteDataProduct.deletionErrorMessage')}`, {
          position: 'top-right',
        });
      } else {
        toast.success(`${t('deleteDataProduct.successMessage')}`, {
          position: 'top-right',
        });
        router.push('/data-products');
      }
    });
    hideModal();
  };
  return (
    <div data-testid="delete-chart-modal">
      <div className="mb-6">
        <div className="border-t h-90 w-full">
          <div className="mt-5"></div>

          <div>
            <p className="mt-12 text-gray-500">
              {t('deleteDataProduct.confirmationMessage')}
            </p>
            <TextInput
              placeholder={t('deleteDataProduct.confirmationPlaceholder')}
              value={confirmationText}
              onChange={(e) => setConfirmationText(e.target.value)}
              className="mt-4"
            />
          </div>
          <div className="mt-8 flex justify-end space-x-2">
            <Button
              type="button"
              className="bg-blue-100 px-4 py-2 text-sm text-blue-900 hover:bg-blue-200 border-0"
              onClick={handleCancel}
            >
              {t('deleteDataProduct.cancelButton')}
            </Button>
            <Button
              onClick={() => handleOk(productId)}
              className="bg-prim hover:bg-prim-hover text-white border-0 text-sm"
              disabled={
                confirmationText !== t('deleteDataProduct.deleteCommand')
              }
            >
              {t('deleteDataProduct.deleteButton')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
