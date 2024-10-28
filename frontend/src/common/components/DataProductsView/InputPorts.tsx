import { DataProduct } from '@/modules/data-product/interface';
import { useTranslation } from 'react-i18next';

interface InputPortProps {
  dataProduct: DataProduct;
}

export default function InputPorts({ dataProduct }: InputPortProps) {
  const { t } = useTranslation();
  return (
    <div>
      <h1 className="text-lg font-medium py-2">{t('inputPorts.info')}</h1>
      <div className="flex flex-row">
        <div className="basis-1/2 space-y-4">
          <div>
            <p className="font-semibold text-gray-500">
              {t('inputPorts.name')}
            </p>
            <p>{dataProduct.data_pipeline}</p>
          </div>
          <div>
            <p className="font-semibold text-gray-500">
              {t('inputPorts.type')}
            </p>
            <p>.hpl</p>
          </div>
          <div>
            <p className="font-semibold text-gray-500">
              {t('inputPorts.desc')}
            </p>
            <p>Empty</p>
          </div>
        </div>
      </div>
    </div>
  );
}
