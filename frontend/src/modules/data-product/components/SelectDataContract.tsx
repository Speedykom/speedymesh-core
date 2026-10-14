import { Card, ListItem, TextInput, List } from '@tremor/react';
import { Search, CheckCircle, ExternalLink } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useListDataContractsQuery } from '@/modules/data-contract/data-contract';
import type { DataContract } from '@/modules/data-contract/interface';
import { useRouter } from 'next/router';

export default function SelectDataContract({
  selectedContractId,
  setSelectedContractId,
}: {
  selectedContractId: string | null;
  setSelectedContractId: React.Dispatch<React.SetStateAction<string | null>>;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [searchName, setSearchName] = useState<string>('');

  const { data, isLoading } = useListDataContractsQuery({
    searchName,
    active: true,
    owned: true,
  });

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
      },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0 },
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="h-full flex flex-col"
    >
      <motion.div
        className="flex-shrink-0 space-y-3 mb-4"
        variants={itemVariants}
      >
        <div className="text-center py-4 bg-gradient-to-r from-primary-50 to-primary-100 rounded-xl">
          <div className="flex items-center justify-center mb-2">
            <div className="p-2 bg-primary-200 rounded-full">
              <Search className="w-5 h-5 text-primary-700" />
            </div>
          </div>
          <h1 className="font-semibold text-base text-primary-900 mb-1">
            {t('createProduct.searchTitle')}
          </h1>
          <p className="text-primary-700 text-xs px-2">
            {t('createProduct.searchDesc1')}
            <span className="font-bold">
              {t('createProduct.searchDesc2')}
            </span>{' '}
            {t('createProduct.searchDesc3')}
          </p>
        </div>
      </motion.div>

      <div className="flex-1 overflow-y-auto">
        <motion.div className="space-y-4" variants={itemVariants}>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
            <TextInput
              data-testid="dp-contract-search"
              placeholder={t('createProduct.searchTitle')}
              value={searchName}
              onChange={(e) => setSearchName(e.target?.value)}
              className="pl-10 transition-all duration-200 hover:border-primary-300 focus:border-primary-500"
            />
          </div>

          <motion.div variants={itemVariants}>
            <Card className="w-full space-y-3 p-4 border-primary-200 hover:border-primary-300 transition-colors duration-200">
              <div className="flex items-center space-x-2">
                <CheckCircle className="w-4 h-4 text-primary-600" />
                <h1 className="text-base font-semibold text-gray-900">
                  {t('createProduct.searchSugg')}
                  <span className="text-red-500 ml-1">*</span>
                </h1>
              </div>

              <div className="max-h-64 overflow-y-auto">
                <List className="space-y-1">
                  {isLoading ? (
                    <motion.div
                      className="flex items-center justify-center py-6"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                    >
                      <div className="flex items-center space-x-2">
                        <motion.div
                          animate={{ rotate: 360 }}
                          transition={{
                            duration: 1,
                            repeat: Number.POSITIVE_INFINITY,
                            ease: 'linear',
                          }}
                          className="w-4 h-4 border-2 border-primary-500 border-t-transparent rounded-full"
                        />
                        <span className="text-gray-600 text-sm">
                          {t('dataContract.loading')}
                        </span>
                      </div>
                    </motion.div>
                  ) : (
                    data
                      ?.slice(0, 5)
                      ?.map((response: DataContract, index: number) => (
                        <motion.div
                          key={response.id}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: index * 0.1 }}
                        >
                          <ListItem className="group py-2">
                            <motion.span
                              data-testid="dp-contract-option"
                              data-contract-name={response?.name}
                              className={`text-sm cursor-pointer transition-all duration-200 ${
                                selectedContractId === response?.id
                                  ? 'font-semibold text-primary-700'
                                  : 'text-gray-700 group-hover:text-primary-600'
                              }`}
                              onClick={() =>
                                setSelectedContractId(response?.id)
                              }
                              whileHover={{ scale: 1.01 }}
                              whileTap={{ scale: 0.99 }}
                            >
                              {response?.name}
                            </motion.span>
                            <span>
                              {selectedContractId === response?.id && (
                                <motion.div
                                  initial={{ scale: 0 }}
                                  animate={{ scale: 1 }}
                                  transition={{
                                    type: 'spring',
                                    stiffness: 500,
                                    damping: 30,
                                  }}
                                >
                                  <CheckCircle className="w-4 h-4 text-primary-600" />
                                </motion.div>
                              )}
                            </span>
                          </ListItem>
                        </motion.div>
                      ))
                  )}
                </List>
              </div>
            </Card>
          </motion.div>

          {selectedContractId === '' && (
            <motion.div
              className="flex flex-col items-end space-y-2 p-3 bg-blue-50 rounded-lg border border-blue-200"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
            >
              <p className="text-xs font-medium text-blue-700">
                {t('createProduct.searchRedirMsg')}
              </p>
              <motion.button
                className="flex items-center space-x-1 text-sm text-blue-600 font-medium hover:text-blue-800 transition-colors duration-200"
                onClick={() => router.push('/data-contracts')}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <span>{t('createProduct.searchRedirBtn')}</span>
                <ExternalLink className="w-3 h-3" />
              </motion.button>
            </motion.div>
          )}
        </motion.div>
      </div>
    </motion.div>
  );
}
