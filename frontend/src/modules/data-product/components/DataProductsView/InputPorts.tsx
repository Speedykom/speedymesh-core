import type { DataProduct } from '@/modules/data-product/interface';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';

interface InputPortProps {
  dataProduct: DataProduct;
}

export default function InputPorts({ dataProduct }: InputPortProps) {
  const { t } = useTranslation();

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0 },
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
      className="my-6 p-6 bg-white rounded-lg shadow-md"
    >
      <h1 className="text-2xl font-bold text-gray-900 mb-4">
        {t('inputPorts.info')}
      </h1>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <motion.div variants={itemVariants}>
          <p className="font-semibold text-gray-700 text-lg">
            {t('inputPorts.name')}
          </p>
          <p className="text-gray-800 text-base">{dataProduct.data_pipeline}</p>
        </motion.div>
        <motion.div variants={itemVariants}>
          <p className="font-semibold text-gray-700 text-lg">
            {t('inputPorts.type')}
          </p>
          <p className="text-gray-800 text-base">.hpl</p>
        </motion.div>
        <motion.div variants={itemVariants}>
          <p className="font-semibold text-gray-700 text-lg">
            {t('inputPorts.desc')}
          </p>
          <p className="text-gray-800 text-base">Empty</p>
        </motion.div>
      </div>
    </motion.div>
  );
}
