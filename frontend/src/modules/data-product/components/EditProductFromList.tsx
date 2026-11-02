import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import { PageLoader } from '@/common/components/ui/PageLoader';
import EditDataProduct from '../views/edit';
import { useGetDataProductQuery } from '../data-product';

interface EditProductFromListProps {
  productId: string;
  onClose: () => void;
}

/**
 * The edit popup of the product page, opened from the list. The list only has
 * a summary of each product, so the full product is loaded first.
 */
export default function EditProductFromList({
  productId,
  onClose,
}: EditProductFromListProps) {
  const { t } = useTranslation();
  const { data, isError } = useGetDataProductQuery(productId);

  if (!data) {
    return (
      <Modal
        isOpen
        onClose={onClose}
        maxWidth="440px"
        title={t('createProduct.editDataTitle')}
      >
        {isError ? (
          <div className="flex items-center gap-3 py-4">
            <AlertCircle className="h-6 w-6 flex-shrink-0 text-red-600" />
            <span className="text-sm font-medium text-red-600">
              {t('dataProductDetails.errorLoadingProductDescription')}
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-center py-12">
            <PageLoader />
          </div>
        )}
      </Modal>
    );
  }

  return <EditDataProduct isOpen onClose={onClose} formDataInput={data} />;
}
