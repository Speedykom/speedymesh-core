import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { CiEdit } from 'react-icons/ci';
import {
  DataProduct,
  DataProductVersion,
} from '@/modules/data-product/interface';
import { useListDataProductYAMLVersionsQuery } from '@/modules/data-product/data-product';

interface AuditTrailProps {
  dataProduct: DataProduct;
}

export default function AuditTrail({ dataProduct }: AuditTrailProps) {
  const { t } = useTranslation();
  const { data, isLoading } = useListDataProductYAMLVersionsQuery({
    id: dataProduct.id,
    objectName: `${dataProduct.name}.yaml`,
  });

  if (isLoading) {
    return <div>{t('auditTrail.loading')}</div>;
  }

  const versions = data?.versions || [];
  const sortedVersions = versions
    .slice()
    .sort((a: DataProductVersion, b: DataProductVersion) => {
      const dateA = new Date(a.last_modified).getTime();
      const dateB = new Date(b.last_modified).getTime();
      if (isNaN(dateA) || isNaN(dateB)) return 0;
      return dateB - dateA;
    });

  if (sortedVersions.length < 2) {
    return <div>{t('auditTrail.noChanges')}</div>;
  }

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
        {sortedVersions.map((version: DataProductVersion, index: number) => {
          if (index === sortedVersions.length - 1) return null;
          const lastModifiedDate = new Date(
            version.last_modified
          ).toLocaleString();

          return (
            <div key={version.version_id} className="flex flex-row max-w-md">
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
                  {t('auditTrail.update')}{' '}
                  <span className="text-gray-500">
                    {t('auditTrail.lastModified')} {lastModifiedDate}
                  </span>
                  <span className="text-blue-500 cursor-pointer">
                    <Link
                      href={{
                        pathname: `/data-products/history/${dataProduct.id}`,
                        query: {
                          name: dataProduct.name,
                          versionId: version.version_id,
                        },
                      }}
                    >
                      {t('auditTrail.changes')}
                    </Link>
                  </span>
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
