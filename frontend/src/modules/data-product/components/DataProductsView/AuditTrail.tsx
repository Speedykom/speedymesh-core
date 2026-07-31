import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { InlineLoader } from '@/common/components/ui/PageLoader';
import { Edit } from 'lucide-react';
import type {
  DataProduct,
  DataProductVersion,
} from '@/modules/data-product/interface';
import { useListDataProductYAMLVersionsQuery } from '@/modules/data-product/data-product';
import { motion } from 'framer-motion';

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
    return (
      <div className="p-4">
        <InlineLoader />
      </div>
    );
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
    return <div className="text-gray-600 p-4">{t('auditTrail.noChanges')}</div>;
  }

  const itemVariants = {
    hidden: { opacity: 0, x: -20 },
    visible: { opacity: 1, x: 0 },
  };

  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        visible: {
          transition: {
            staggerChildren: 0.1,
          },
        },
      }}
      className="bg-white border border-gray-200 p-6 rounded-lg shadow-md my-6"
    >
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-gray-900">
          {t('auditTrail.auditTrail')}
        </h2>
        <p className="text-base text-gray-600 mt-1">{t('auditTrail.title')}</p>
      </div>
      <div className="space-y-6">
        {sortedVersions.map((version: DataProductVersion, index: number) => {
          if (index === sortedVersions.length - 1) return null;
          const lastModifiedDate = new Date(
            version.last_modified
          ).toLocaleString();
          return (
            <motion.div
              key={version.version_id}
              className="flex flex-col sm:flex-row max-w-2xl"
              variants={itemVariants}
            >
              <div className="flex justify-center sm:justify-start items-center sm:basis-1/12 mx-2 relative mb-2 sm:mb-0">
                <motion.div
                  className="border border-gray-300 p-2 rounded-full bg-gray-50 text-gray-700"
                  whileHover={{ scale: 1.1, rotate: 10 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 10 }}
                >
                  <Edit size={24} />
                </motion.div>
                {index < sortedVersions.length - 2 && (
                  <div className="absolute left-1/2 top-full h-full w-px bg-gray-300 transform -translate-x-1/2 sm:hidden" />
                )}
                {index < sortedVersions.length - 2 && (
                  <div className="absolute left-1/2 top-full h-full w-px bg-gray-300 transform -translate-x-1/2 hidden sm:block" />
                )}
              </div>
              <div className="sm:basis-11/12 pl-4 sm:pl-0">
                <p className="font-semibold text-gray-800 text-base">
                  <span className="cursor-pointer font-bold text-blue-600 hover:text-blue-700 transition-colors duration-200">
                    {dataProduct.name}{' '}
                  </span>
                  {t('auditTrail.update')}{' '}
                  <span className="text-gray-500 font-normal">
                    {t('auditTrail.lastModified')} {lastModifiedDate}
                  </span>
                  <span className="text-blue-600 cursor-pointer ml-2 hover:text-blue-700 transition-colors duration-200">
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
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}
