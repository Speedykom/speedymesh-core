import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { CiEdit } from 'react-icons/ci';
import { DataProduct } from '@/modules/data-product/interface';

function Line() {
  return (
    <svg width="30" height="30">
      <line x1="25" y1="10" x2="25" y2="40" stroke="#d1d5db" strokeWidth="2" />
    </svg>
  );
}

interface AuditTrailProps {
  dataProduct: DataProduct;
}

export default function AuditTrail({ dataProduct }: AuditTrailProps) {
  const { t } = useTranslation();
  return (
    <div className="bg-gray-100 border-[.5px] p-2 rounded-md">
      <div className="mt-1 mb-5">
        <h2 className="text-xl font-semibold text-gray-600">
          {t('auditTrail.auditTrail')}
        </h2>
        <p className="text-sm font-medium text-gray-600">
          {t('auditTrail.title')}
        </p>
      </div>
      <div className="space-y-4">
        <div className="flex flex-row max-w-md">
          <div className="basis-1/12 flex justify-center items-center mx-2 relative">
            <div className="border border-gray-300 p-1 rounded-full">
              <CiEdit size={22} />
            </div>
            <div className="absolute top-8 right-3">
              <Line />
            </div>
          </div>
          <div className="basis-11/12">
            <p className="font-semibold text-gray-600">
              <span className="cursor-pointer font-semibold text-blue-500">
                {dataProduct.name}{' '}
              </span>
              {t('auditTrail.update')}
              <span className="text-blue-500 cursor-pointer">
                <Link href="/data-products/history/1">
                  {t('auditTrail.changes')}
                </Link>
              </span>
            </p>
            <p className="font-normal italic text-gray-600">
              1 hour ago By User XY
            </p>
          </div>
        </div>
        <div className="flex flex-row max-w-md">
          <div className="basis-1/12 flex justify-center items-center mx-2 relative">
            <div className="border border-gray-300 p-1 rounded-full">
              <CiEdit size={22} />
            </div>
            <div className="absolute top-8 right-3">
              <Line />
            </div>
          </div>
          <div className="basis-11/12">
            <p className="font-semibold text-gray-600">
              <span className="cursor-pointer font-semibold text-blue-500">
                {dataProduct.name}{' '}
              </span>
              {t('auditTrail.update')}
              <span className="text-blue-500 cursor-pointer">
                <Link href="/data-products/history/1">
                  {t('auditTrail.changes')}
                </Link>
              </span>
            </p>
            <p className="font-normal italic text-gray-600">
              3 hour ago By User XY
            </p>
          </div>
        </div>
        <div className="flex flex-row max-w-md">
          <div className="basis-1/12 flex justify-center items-center mx-2 relative">
            <div className="border border-gray-300 p-1 rounded-full">
              <CiEdit size={22} />
            </div>
            <div className="absolute top-8 right-3">
              <Line />
            </div>
          </div>
          <div className="basis-11/12">
            <p className="font-semibold text-gray-600">
              <span className="cursor-pointer font-semibold text-blue-500">
                {dataProduct.name}{' '}
              </span>
              {t('auditTrail.update')}
              <span className="text-blue-500 cursor-pointer">
                <Link href="/data-products/history/1">
                  {t('auditTrail.changes')}
                </Link>
              </span>
            </p>
            <p className="font-normal italic text-gray-600">
              6 days ago By User XY
            </p>
          </div>
        </div>
        <div className="flex flex-row max-w-md">
          <div className="basis-1/12 flex justify-center items-center mx-2 relative">
            <div className="border border-gray-300 p-1 rounded-full">
              <CiEdit size={22} />
            </div>
          </div>
          <div className="basis-11/12">
            <p className="font-semibold text-gray-600">
              <span className="cursor-pointer font-semibold text-blue-500">
                {dataProduct.name}{' '}
              </span>
              {t('auditTrail.update')}
              <span className="text-blue-500 cursor-pointer">
                <Link href="/data-products/history/1">
                  {t('auditTrail.changes')}
                </Link>
              </span>
            </p>
            <p className="font-normal italic text-gray-600">
              1 week ago By User XY
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
