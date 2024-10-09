import { useTranslation } from 'react-i18next';
import { Card, Callout, Button } from '@tremor/react';
import {
  UserGroupIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import { RiDeleteBin6Line } from 'react-icons/ri';
import { useModal } from '@/common/hooks/use-modal';
import { Delete } from '../views/delete';
// import { Link } from 'react-router-dom';

interface ProductCardProps {
  title: string;
  country: string;
  noConsumer: string;
  update: string;
  team: string;
  calloutTitle: string;
  productId: string;
}

export default function ProductCard({
  title,
  country,
  noConsumer,
  update,
  team,
  calloutTitle,
  productId,
}: ProductCardProps) {
  const { t } = useTranslation();

  const { showModal, hideModal } = useModal();

  const handleCancel = () => {
    hideModal();
  };
  const showDataProductDeleteConfirmModal = (name: string) => {
    showModal({
      title: `${t('deleteDataProduct.title')} ${name}`,
      Component: () => (
        <div>
          <Delete
            hideModal={hideModal}
            handleCancel={handleCancel}
            productId={productId}
          />
        </div>
      ),
    });
  };

  return (
    <Card className="p-4 border border-gray-300 rounded shadow-md bg-white">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-xl font-semibold text-black">{title}</h2>
      </div>
      <h3 className="mt-2 text-gray-600">Country: {country}</h3>
      <h3 className="mt-2 text-gray-600">No of Consumers: {noConsumer}</h3>
      <h3 className="mt-2 text-gray-600">Update: {update}</h3>
      <h3 className="mt-2 text-gray-600 mb-4 flex items-center">
        <UserGroupIcon className="w-4 h-4 mr-1" />
        Team: {team}
      </h3>
      <div className="w-full mb-4">
        <Callout
          icon={ExclamationTriangleIcon}
          title={calloutTitle}
          color="red"
          className="w-full"
        />
        <div className="flex flex-row space-x-1 mx-3 justify-center !mt-3 !mb-0">
          <Button
            variant="light"
            className="basis-2/12 border rounded-md"
            onClick={() => showDataProductDeleteConfirmModal(title)}
          >
            <RiDeleteBin6Line className="text-2xl text-green-600" />
          </Button>
        </div>
      </div>
    </Card>
  );
}
