import type React from 'react';
import CopyLogsButton from './CopyLogsButton';

import {
  Badge,
  Button,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { useState, useEffect, useCallback } from 'react';
import type {
  DataProduct,
  Tag,
  TeamMember,
  ValidationCheck,
  ValidationResult,
} from '@/modules/data-product/interface';
import { useGetDagByIdQuery } from '@/modules/process/process';
import {
  useGetTagsQuery,
  useGetLatestValidationResultQuery,
  useGetValidationHistoryQuery,
  useGetDataProductHasDataQuery,
} from '@/modules/data-product/data-product';
import { useSelector } from 'react-redux';
import { selectCurrentUser } from '@/modules/auth/auth';
import { CheckCircle, XCircle } from 'lucide-react'; // Updated icons
import { dataProductApi } from '@/modules/data-product/data-product';
import { useDispatch } from 'react-redux';
import { useWebSocket } from '@/common/websocket/WebSocketProvider';
import { motion, AnimatePresence } from 'framer-motion';

interface GeneralDataProductsProps {
  dataProduct: DataProduct;
}

export default function GeneralDataProducts({
  dataProduct,
}: GeneralDataProductsProps) {
  const { t } = useTranslation();
  const currentUser = useSelector(selectCurrentUser);
  const dispatch = useDispatch();
  const {
    isConnected,
    subscribeToDataProduct,
    onValidationUpdate,
    offValidationUpdate,
  } = useWebSocket();
  const [isValidationPending, setIsValidationPending] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(10);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [selectedLogs, setSelectedLogs] = useState<object | null>(null);
  const [selectedChecks, setSelectedChecks] = useState<
    ValidationCheck[] | null
  >(null);

  const handleValidationUpdate = useCallback(
    (payload: { data_product_id: string; validation_id: string }) => {
      if (payload.data_product_id === dataProduct.id) {
        setIsValidationPending(false);
        dispatch(
          dataProductApi.util.invalidateTags([
            { type: 'ValidationResult', id: payload.data_product_id },
            { type: 'ValidationHistory', id: payload.data_product_id },
          ])
        );
      }
    },
    [dispatch, dataProduct.id]
  );

  const [pos, setPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!selectedLogs && !selectedChecks) {
      return;
    }

    const handleMouseMove = (e: MouseEvent) => {
      const x = (e.clientX / window.innerWidth) * 100;
      const y = (e.clientY / window.innerHeight) * 100;
      setPos({ x, y });
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [selectedLogs, selectedChecks]);

  useEffect(() => {
    if (!currentUser?.id || !dataProduct?.id || !isConnected) {
      return;
    }
    subscribeToDataProduct(dataProduct.id);
    onValidationUpdate(handleValidationUpdate);
    return () => {
      offValidationUpdate(handleValidationUpdate);
      setIsValidationPending(false);
    };
  }, [
    currentUser?.id,
    dataProduct?.id,
    isConnected,
    subscribeToDataProduct,
    onValidationUpdate,
    offValidationUpdate,
    handleValidationUpdate,
  ]);

  // Fetch latest validation result
  const {
    data: validationResult,
    isLoading: isValidationLoading,
    error: validationError,
    refetch,
  } = useGetLatestValidationResultQuery(
    {
      dataProductId: dataProduct.id,
    },
    {
      skip: !dataProduct.id,
      refetchOnMountOrArgChange: false,
      refetchOnFocus: false,
      refetchOnReconnect: true,
    }
  );

  const shouldCheckHasData =
    !isValidationLoading &&
    !isValidationPending &&
    !validationResult &&
    !validationError;

  const { data: hasDataResp } = useGetDataProductHasDataQuery(
    {
      dataProductId: dataProduct.id,
    },
    { skip: !shouldCheckHasData }
  );

  const {
    data: validationHistory,
    isLoading: isHistoryLoading,
    error: historyError,
  } = useGetValidationHistoryQuery(
    {
      dataProductId: dataProduct.id,
      limit: historyLimit,
    },
    {
      skip: !dataProduct.id,
      refetchOnMountOrArgChange: false,
      refetchOnFocus: false,
      refetchOnReconnect: true,
    }
  );

  useEffect(() => {
    if (validationResult) {
      setIsValidationPending(false);
    }
    if (validationError && isValidationPending) {
      // Force refetch if pending and error persists
      refetch();
    }
  }, [validationResult, isValidationPending, validationError, refetch]);

  useEffect(() => {
    if (isValidationPending) {
      const timeout = setTimeout(() => {
        setIsValidationPending(false);
        dispatch(
          dataProductApi.util.invalidateTags([
            { type: 'ValidationResult', id: dataProduct.id },
            { type: 'ValidationHistory', id: dataProduct.id },
          ])
        );
      }, 30000);
      return () => clearTimeout(timeout);
    }
  }, [isValidationPending, dispatch, dataProduct.id]);

  const { data } = useGetDagByIdQuery(dataProduct.name);
  const formattedNextExecution =
    data?.next_dagrun === null || data?.next_dagrun === undefined
      ? t('dataProductDetails.nextExecutionOnceText')
      : new Date(data.next_dagrun).toLocaleDateString();
  const scheduleInterval = data?.schedule_interval?.value;

  const { data: tagsData } = useGetTagsQuery();
  const availableTags: Tag[] =
    tagsData && Array.isArray(tagsData.tags) ? tagsData.tags : [];
  const dataProductTags = availableTags.filter((availableTag) =>
    dataProduct.tags.includes(availableTag.id)
  );

  const handleLimitChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = Number.parseInt(e.target.value);
    if (!isNaN(value) && value >= 1 && value <= 50) {
      setHistoryLimit(value);
    }
  };

  const toggleHistory = () => {
    setIsHistoryOpen(!isHistoryOpen);
  };

  const showLogsModal = (logs: object) => {
    setSelectedLogs(logs);
  };

  const showChecksDetails = (checks: ValidationCheck[]) => {
    setSelectedChecks(checks);
  };

  const closeModal = () => {
    setSelectedLogs(null);
    setSelectedChecks(null);
  };

  const cardVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0 },
  };

  return (
    <section className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-6xl my-6">
      <motion.div
        className="md:col-span-1"
        initial="hidden"
        animate="visible"
        variants={cardVariants}
        transition={{ duration: 0.3 }}
      >
        <Card className="h-full p-6 space-y-4 shadow-md rounded-lg">
          <div>
            <p className="text-lg font-semibold text-gray-800">
              {t('dataProductDetails.firstCardNameLabel')}
            </p>
            <p className="text-gray-600 text-sm">{dataProduct.name}</p>
          </div>
          <div>
            <p className="text-lg font-semibold text-gray-800">
              {t('dataProductDetails.firstCardDescriptionLabel')}
            </p>
            {dataProduct.description && (
              <div className="space-y-2 pl-4">
                <p className="text-gray-600 text-sm">
                  {t('dataProductDetails.descriptionPurpose')}{' '}
                  {dataProduct.description.purpose}
                </p>
                <p className="text-gray-600 text-sm">
                  {t('dataProductDetails.descriptionLimitations')}{' '}
                  {dataProduct.description.limitations}
                </p>
                <p className="text-gray-600 text-sm">
                  {t('dataProductDetails.descriptionUsage')}{' '}
                  {dataProduct.description.usage}
                </p>
              </div>
            )}
          </div>
          <div>
            <p className="text-lg font-semibold text-gray-800">
              {t('dataProductDetails.firstCardAccessTypeLabel')}
            </p>
            <p className="text-gray-600 text-sm">{dataProduct.access_type}</p>
          </div>
          <div>
            <p className="text-lg font-semibold text-gray-800">
              {t('dataProductDetails.firstCardOwnerLabel')}
            </p>
            <p className="text-gray-600 text-sm">
              {dataProduct.team?.members?.find(
                (m: TeamMember) => m.role === 'owner'
              )?.name ?? t('common.notSet')}
            </p>
          </div>
        </Card>
      </motion.div>

      <motion.div
        className="md:col-span-1"
        initial="hidden"
        animate="visible"
        variants={cardVariants}
        transition={{ duration: 0.3, delay: 0.1 }}
      >
        <Card className="h-full p-6 flex flex-col justify-center gap-y-4 shadow-md rounded-lg">
          <div>
            <p className="text-lg font-semibold text-gray-800">
              {t('dataProductDetails.secondCardDataPipelineLabel')}
            </p>
            <p className="text-gray-600 text-sm">{dataProduct.data_pipeline}</p>
          </div>
          <div>
            <p className="text-lg font-semibold text-gray-800">
              {t('dataProductDetails.secondCardScheduleIntervalLabel')}
            </p>
            <p className="text-gray-600 text-sm">{scheduleInterval}</p>
          </div>
          <div>
            <p className="text-lg font-semibold text-gray-800">
              {t('dataProductDetails.secondCardNextExecutionLabel')}
            </p>
            <p className="text-gray-600 text-sm">{formattedNextExecution}</p>
          </div>
          <div>
            <p className="text-lg font-semibold text-gray-800">
              {t('dataProductDetails.secondCardTagsLabel')}
            </p>
            <div className="flex flex-wrap gap-x-2 gap-y-1 my-1">
              {dataProductTags.map((tag) => (
                <Badge
                  key={tag.id}
                  className="bg-[#EFF6FF] text-[#1D4ED8] border-[#1D4ED8] border-[1px] px-3 py-1 rounded-full text-xs font-medium"
                >
                  {tag.name}
                </Badge>
              ))}
            </div>
          </div>
        </Card>
      </motion.div>

      <div className="md:col-span-1 grid grid-rows-2 gap-4">
        <motion.div
          initial="hidden"
          animate="visible"
          variants={cardVariants}
          transition={{ duration: 0.3, delay: 0.2 }}
        >
          <Card className="h-full p-6 flex items-center shadow-md rounded-lg">
            <div>
              <p className="text-lg font-semibold text-gray-800">
                {t('dataProductDetails.thirdCardTotalConsumersLabel')}
              </p>
              <p className="text-gray-600 text-sm">{dataProduct.consumers}</p>
            </div>
          </Card>
        </motion.div>

        <motion.div
          initial="hidden"
          animate="visible"
          variants={cardVariants}
          transition={{ duration: 0.3, delay: 0.3 }}
        >
          <Card className="h-full p-6 flex items-center shadow-md rounded-lg">
            <div className="space-y-2">
              <p className="text-lg font-semibold text-gray-800 py-1">
                {t('dataProductDetails.fourthCardDataContractLabel')}
              </p>
              {(isValidationPending || isValidationLoading) && (
                <p className="text-sm text-gray-700 animate-pulse">
                  {t('dataProductDetails.validationProgress')}
                </p>
              )}
              {validationResult && (
                <p className="text-sm text-gray-700">
                  {validationResult.result === 'passed' ? (
                    <>
                      <CheckCircle className="inline-block text-green-500 w-4 h-4 mr-1" />
                      {t('dataProductDetails.validationPassedTitle')}:{' '}
                      {t('dataProductDetails.validationPassedMessage')}
                    </>
                  ) : validationResult.result === 'failed' ? (
                    <>
                      <XCircle className="inline-block text-red-500 w-4 h-4 mr-1" />
                      {t('dataProductDetails.validationFailedTitle')}:{' '}
                      {t('dataProductDetails.validationFailedMessage')}
                    </>
                  ) : validationResult.result === 'error' ? (
                    <>
                      <XCircle className="inline-block text-red-500 w-4 h-4 mr-1" />
                      {t('dataProductDetails.validationErrorTitle')}:{' '}
                      {t('dataProductDetails.validationErrorMessage')}
                    </>
                  ) : (
                    t('dataProductDetails.validationUnknown')
                  )}
                </p>
              )}
              {!isValidationLoading &&
                !isValidationPending &&
                !validationResult && (
                  <>
                    {validationError ? (
                      <p className="text-sm text-red-500">
                        {t('dataProductDetails.errorLoadingValidationResult')}
                      </p>
                    ) : hasDataResp?.has_data === false ? (
                      <p className="text-sm text-gray-700">
                        {t('dataProductDetails.noValidationResultNoData')}
                      </p>
                    ) : (
                      <p className="text-sm text-gray-700">
                        {t('dataProductDetails.noValidationResult')}
                      </p>
                    )}
                  </>
                )}
            </div>
          </Card>
        </motion.div>
      </div>

      {validationResult && (
        <motion.div
          className="col-span-full p-6 shadow-md rounded-lg"
          initial="hidden"
          animate="visible"
          variants={cardVariants}
          transition={{ duration: 0.3, delay: 0.4 }}
        >
          <Card>
            <p className="text-xl font-bold mb-4 text-gray-900">
              {t('dataProductDetails.validationResultLabel')}
            </p>
            <p className="text-sm text-gray-600 mb-3">
              {t('dataProductDetails.lastValidated')}{' '}
              {new Date(validationResult.timestamp_end).toLocaleString()}
            </p>
            <div className="space-y-3">
              {validationResult.checks?.map(
                (check: ValidationCheck, index: number) => (
                  <motion.div
                    key={index}
                    className={`flex items-start space-x-3 p-3 rounded-md transition-all duration-200 ease-in-out ${
                      check.result === 'failed' || check.result === 'error'
                        ? 'bg-red-50 border-l-4 border-red-400'
                        : 'bg-green-50 border-l-4 border-green-400'
                    } hover:shadow-sm`}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.2, delay: index * 0.05 }}
                  >
                    {check.result === 'passed' ? (
                      <CheckCircle className="text-green-600 w-6 h-6 mt-0.5" />
                    ) : (
                      <XCircle className="text-red-600 w-6 h-6 mt-0.5" />
                    )}
                    <div>
                      <p className="text-base font-medium text-gray-900">
                        {check.name}
                      </p>
                      {(check.result === 'failed' ||
                        check.result === 'error') &&
                        check.reason && (
                          <p className="text-sm text-red-700 mt-1 italic">
                            {t('dataProductDetails.reason')} {check.reason}
                          </p>
                        )}
                    </div>
                  </motion.div>
                )
              )}
            </div>
            <div className="mt-6">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => showLogsModal(validationResult.details?.logs)}
                className="bg-gray-100 hover:bg-gray-200 text-gray-700 transition-all duration-200 ease-in-out"
              >
                {t('dataProductDetails.viewLogs')}
              </Button>
            </div>
            <div className="mt-8 space-y-4">
              <Button
                size="md"
                variant="secondary"
                onClick={toggleHistory}
                className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 transition-all duration-200 ease-in-out"
              >
                {isHistoryOpen
                  ? t('dataProductDetails.hideHistory')
                  : t('dataProductDetails.showHistory')}
              </Button>
              {isHistoryOpen && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4 overflow-hidden"
                >
                  <div className="flex items-center space-x-2">
                    <label
                      htmlFor="historyLimit"
                      className="text-sm text-gray-700"
                    >
                      {t('dataProductDetails.historyLimitLabel')}
                    </label>
                    <input
                      id="historyLimit"
                      type="number"
                      min="1"
                      max="50"
                      value={historyLimit}
                      onChange={handleLimitChange}
                      className="w-20 p-2 border border-gray-300 rounded-md text-sm focus:ring-primary focus:border-primary transition-all duration-200"
                    />
                  </div>
                  {isHistoryLoading && (
                    <p className="text-sm text-gray-700 animate-pulse">
                      {t('dataProductDetails.historyLoading')}
                    </p>
                  )}
                  {historyError && (
                    <p className="text-sm text-red-500">
                      {t('dataProductDetails.errorLoadingHistory')}
                    </p>
                  )}
                  {validationHistory && validationHistory.length > 0 ? (
                    <div className="overflow-x-auto">
                      <Table className="min-w-full divide-y divide-gray-200">
                        <TableHead className="bg-gray-50">
                          <TableRow>
                            <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('dataProductDetails.historyId')}
                            </TableHeaderCell>
                            <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('dataProductDetails.historyTimestamp')}
                            </TableHeaderCell>
                            <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('dataProductDetails.historyResult')}
                            </TableHeaderCell>
                            <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t(
                                'dataProductDetails.historyDataContractVersion'
                              )}
                            </TableHeaderCell>
                            <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('dataProductDetails.historyChecks')}
                            </TableHeaderCell>
                          </TableRow>
                        </TableHead>
                        <TableBody className="bg-white divide-y divide-gray-200">
                          {validationHistory.map(
                            (validation: ValidationResult, index: number) => (
                              <motion.tr
                                key={validation.id}
                                className="hover:bg-gray-50 transition-colors duration-150"
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{
                                  duration: 0.2,
                                  delay: index * 0.03,
                                }}
                              >
                                <TableCell className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                                  {validation.id}
                                </TableCell>
                                <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                  {new Date(
                                    validation.timestamp_end
                                  ).toLocaleString()}
                                </TableCell>
                                <TableCell className="px-6 py-4 whitespace-nowrap text-sm">
                                  <Badge
                                    color={
                                      validation.result === 'passed'
                                        ? 'green'
                                        : validation.result === 'failed'
                                          ? 'red'
                                          : 'orange'
                                    }
                                    className="px-2 py-1 rounded-full text-xs font-semibold"
                                  >
                                    {t(
                                      validation.result === 'passed'
                                        ? 'dataProductDetails.validationPassedTitle'
                                        : validation.result === 'failed'
                                          ? 'dataProductDetails.validationFailedTitle'
                                          : validation.result === 'error'
                                            ? 'dataProductDetails.validationErrorTitle'
                                            : 'dataProductDetails.validationUnknown'
                                    )}
                                  </Badge>
                                </TableCell>
                                <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                  {validation.data_contract_version}
                                </TableCell>
                                <TableCell className="px-6 py-4 whitespace-nowrap text-sm">
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    onClick={() =>
                                      showChecksDetails(validation.checks)
                                    }
                                    className="bg-gray-100 hover:bg-gray-200 text-gray-700 transition-all duration-200 ease-in-out"
                                  >
                                    {t('dataProductDetails.viewChecks')}
                                  </Button>
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    onClick={() =>
                                      showLogsModal(validation.details?.logs)
                                    }
                                    className="ml-2 bg-gray-100 hover:bg-gray-200 text-gray-700 transition-all duration-200 ease-in-out"
                                  >
                                    {t('dataProductDetails.viewLogs')}
                                  </Button>
                                </TableCell>
                              </motion.tr>
                            )
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    !isHistoryLoading && (
                      <p className="text-sm text-gray-700">
                        {t('dataProductDetails.noValidationHistory')}
                      </p>
                    )
                  )}
                </motion.div>
              )}
            </div>
          </Card>
        </motion.div>
      )}
      <AnimatePresence>
        {(selectedLogs || selectedChecks) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
            onClick={closeModal}
            style={{
              background: `radial-gradient(circle at ${pos.x}% ${pos.y}%,  rgba(75, 85, 85, 0.25) 30%, rgba(75, 85, 85, 0.37) 45%)`,
              transition: 'background 0.05s',
            }}
            className="fixed inset-0 bg-black/20 bg-opacity-50 flex items-center justify-center z-[10000] p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.3 }}
              className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center p-4">
                <h2 className="text-xl font-bold text-gray-900">
                  {selectedLogs
                    ? t('dataProductDetails.logsModalTitle')
                    : t('dataProductDetails.checksModalTitle')}
                </h2>
                <button
                  onClick={closeModal}
                  className="text-gray-500 hover:text-gray-700 transition-colors duration-200"
                  aria-label="Close modal"
                >
                  <XCircle className="w-7 h-7" />
                </button>
              </div>
              <div className="p-6 pr-4 pt-0 overflow-y-scroll mt-1 mr-1 h-[80vh] [scrollbar-width:2px]  [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar]:p-5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-300/80 hover:[&::-webkit-scrollbar-thumb]:bg-gray-500/80">
                {selectedLogs && (
                  <div className="relative bg-gray-100 rounded-md">
                    <div className="sticky top-0 right-0 flex justify-end bg-gray-100/100 rounded-md ">
                      <p className="w-full px-5 py-2 text-gray-400">
                        {selectedLogs
                          ? t('dataProductDetails.logsModalTitle')
                          : t('dataProductDetails.checksModalTitle')}
                      </p>
                      <CopyLogsButton
                        logs={JSON.stringify(selectedLogs, null, 2)}
                      />
                    </div>
                    <pre className="bg-gray-100 p-4 rounded-md text-sm overflow-x-auto font-mono text-gray-800">
                      {JSON.stringify(selectedLogs, null, 2)}
                    </pre>
                  </div>
                )}
                {selectedChecks && (
                  <div className="space-y-3">
                    {selectedChecks.map((check, index) => (
                      <div
                        key={index}
                        className={`flex items-start space-x-3 p-3 rounded-md ${
                          check.result === 'failed' || check.result === 'error'
                            ? 'bg-red-50 border-l-4 border-red-400'
                            : 'bg-green-50 border-l-4 border-green-400'
                        }`}
                      >
                        {check.result === 'passed' ? (
                          <CheckCircle className="text-green-600 w-6 h-6 mt-0.5" />
                        ) : (
                          <XCircle className="text-red-600 w-6 h-6 mt-0.5" />
                        )}
                        <div>
                          <p className="text-base font-medium text-gray-900">
                            {check.name}
                          </p>
                          {(check.result === 'failed' ||
                            check.result === 'error') &&
                            check.reason && (
                              <p className="text-sm text-red-700 mt-1 italic">
                                {t('dataProductDetails.reason')} {check.reason}
                              </p>
                            )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
