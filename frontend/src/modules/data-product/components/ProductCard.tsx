import React from 'react';
import { useDeleteDataProductMutation } from './../data-product';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Card, Callout, Button } from '@tremor/react';
import {
  UserGroupIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';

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
  const [deleteDataProduct] = useDeleteDataProductMutation();
  const handleOk = (productId: string) => {
    //delete dataProduct
    deleteDataProduct(productId).then((res: any) => {
      if (res.error) {
        toast.error(`${t('deleteDataProduct.deletionErrorMessage')}`, {
          position: 'top-right',
        });
      } else {
        toast.success(`${t('deleteDataProduct.successMessage')}`, {
          position: 'top-right',
        });
      }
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
        ></Callout>
        <Button
          variant="light"
          className="basis-2/12 border rounded-md"
          // onClick={() => showPipelineDeleteConfirmModal(item?.name)}
          onClick={() => handleOk(productId)}
        ></Button>
      </div>
    </Card>
  );
}
