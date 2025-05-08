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
import {
  DataProduct,
  Tag,
  ValidationCheck,
  ValidationResult,
} from '@/modules/data-product/interface';
import { useGetDagByIdQuery } from '@/modules/process/process';
import {
  useGetTagsQuery,
  useGetLatestValidationResultQuery,
  useGetValidationHistoryQuery,
} from '@/modules/data-product/data-product';
import { useSelector } from 'react-redux';
import { selectCurrentUser } from '@/modules/auth/auth';
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/solid';
import { dataProductApi } from '@/modules/data-product/data-product';
import { useDispatch } from 'react-redux';
import { useWebSocket } from '@/common/websocket/WebSocketProvider';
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

  useEffect(() => {
    if (!currentUser?.id || !dataProduct?.id || !isConnected) {
      return;
    }
    subscribeToDataProduct(dataProduct.id);
    onValidationUpdate(handleValidationUpdate);
    setIsValidationPending(true);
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
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    }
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
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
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
        refetch();
      }, 30000);
      return () => clearTimeout(timeout);
    }
  }, [isValidationPending, refetch]);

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
    const value = parseInt(e.target.value);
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

  return (
    <section className="grid grid-rows-2 grid-cols-3 gap-3 max-w-4xl my-3">
      <Card className=" row-span-2 col-span-1 space-y-1 m-0!">
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardNameLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.name}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardDescriptionLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.description}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardAccessTypeLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.access_type}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.firstCardOwnerLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.owner_name}</p>
        </div>
      </Card>
      <Card className=" row-span-2 col-span-1 flex flex-col justify-center gap-y-3">
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardDataPipelineLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.data_pipeline}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardScheduleIntervalLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{scheduleInterval}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardNextExecutionLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{formattedNextExecution}</p>
        </div>
        <div>
          <p className="text-lg">
            {t('dataProductDetails.secondCardTagsLabel')}
          </p>
          <div className="flex flex-wrap gap-x-1 my-1">
            {dataProductTags.map((tag) => (
              <Badge
                key={tag.id}
                className="bg-[#EFF6FF] text-[#1D4ED8] border-[#1D4ED8] border-[1px]"
              >
                {tag.name}
              </Badge>
            ))}
          </div>
        </div>
      </Card>
      <Card className=" row-span-1 col-span-1 flex items-center">
        <div>
          <p className="text-lg">
            {t('dataProductDetails.thirdCardTotalConsumersLabel')}
          </p>
          <p className="text-[#6B7280] text-sm">{dataProduct.consumers}</p>
        </div>
      </Card>
      <Card className="row-span-1 col-span-1 flex items-center">
        <div className="space-y-1">
          <p className="text-lg py-1">
            {t('dataProductDetails.fourthCardDataContractLabel')}
          </p>
          {(isValidationPending || isValidationLoading) && (
            <p className="text-sm text-gray-700">
              {t('dataProductDetails.validationProgress')}
            </p>
          )}
          {validationResult && (
            <p className="text-sm text-gray-700">
              {validationResult.result === 'passed' ? (
                <>
                  {t('dataProductDetails.validationPassedTitle')}:
                  {t('dataProductDetails.validationPassedMessage')}
                </>
              ) : validationResult.result === 'failed' ? (
                <>
                  {t('dataProductDetails.validationFailedTitle')}:
                  {t('dataProductDetails.validationFailedMessage')}
                </>
              ) : validationResult.result === 'error' ? (
                <>
                  {t('dataProductDetails.validationErrorTitle')}:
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
                ) : (
                  <p className="text-sm text-gray-700">
                    {t('dataProductDetails.noValidationResult')}
                  </p>
                )}
              </>
            )}
        </div>
      </Card>

      {validationResult && (
        <Card className="col-span-3 p-4">
          <p className="text-lg font-semibold mb-3">
            {t('dataProductDetails.validationResultLabel')}
          </p>
          <p className="text-sm text-gray-600 mb-2">
            {t('dataProductDetails.lastValidated')}{' '}
            {new Date(validationResult.timestamp_end).toLocaleString()}
          </p>
          <div className="space-y-2">
            {validationResult.checks?.map(
              (check: ValidationCheck, index: number) => (
                <div
                  key={index}
                  className={`flex items-start space-x-2 p-2 rounded-md ${
                    check.result === 'failed' || check.result === 'error'
                      ? 'bg-red-50 border-l-4 border-red-400'
                      : ''
                  }`}
                >
                  {check.result === 'passed' ? (
                    <CheckCircleIcon className="text-green-500 w-5 h-5 mt-0.5" />
                  ) : (
                    <XCircleIcon className="text-red-500 w-5 h-5 mt-0.5" />
                  )}
                  <div>
                    <p className="text-sm font-medium text-gray-900">
                      {check.name}
                    </p>
                    {(check.result === 'failed' || check.result === 'error') &&
                      check.reason && (
                        <p className="text-sm text-red-700 mt-1 italic">
                          {t('dataProductDetails.reason')}
                          {check.reason}
                        </p>
                      )}
                  </div>
                </div>
              )
            )}
          </div>
          <div className="mt-4">
            <Button
              size="xs"
              variant="secondary"
              onClick={() => showLogsModal(validationResult.details?.logs)}
            >
              {t('dataProductDetails.viewLogs')}
            </Button>
          </div>
          <div className="mt-4 space-y-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={toggleHistory}
              className="w-full"
            >
              {isHistoryOpen
                ? t('dataProductDetails.hideHistory')
                : t('dataProductDetails.showHistory')}
            </Button>
            {isHistoryOpen && (
              <div className="space-y-2">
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
                    className="w-16 p-1 border border-gray-300 rounded-md text-sm"
                  />
                </div>
                {isHistoryLoading && (
                  <p className="text-sm text-gray-700">
                    {t('dataProductDetails.historyLoading')}
                  </p>
                )}
                {historyError && (
                  <p className="text-sm text-red-500">
                    {t('dataProductDetails.errorLoadingHistory')}
                  </p>
                )}
                {validationHistory && validationHistory.length > 0 ? (
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableHeaderCell>
                          {t('dataProductDetails.historyId')}
                        </TableHeaderCell>
                        <TableHeaderCell>
                          {t('dataProductDetails.historyTimestamp')}
                        </TableHeaderCell>
                        <TableHeaderCell>
                          {t('dataProductDetails.historyResult')}
                        </TableHeaderCell>
                        <TableHeaderCell>
                          {t('dataProductDetails.historyDataContractVersion')}
                        </TableHeaderCell>
                        <TableHeaderCell>
                          {t('dataProductDetails.historyChecks')}
                        </TableHeaderCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {validationHistory.map((validation: ValidationResult) => (
                        <TableRow key={validation.id}>
                          <TableCell>{validation.id}</TableCell>
                          <TableCell>
                            {new Date(
                              validation.timestamp_end
                            ).toLocaleString()}
                          </TableCell>
                          <TableCell>
                            {t(
                              validation.result === 'passed'
                                ? 'dataProductDetails.validationPassedTitle'
                                : validation.result === 'failed'
                                  ? 'dataProductDetails.validationFailedTitle'
                                  : validation.result === 'error'
                                    ? 'dataProductDetails.validationErrorTitle'
                                    : 'dataProductDetails.validationUnknown'
                            )}
                          </TableCell>
                          <TableCell>
                            {validation.data_contract_version}
                          </TableCell>
                          <TableCell>
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() =>
                                showChecksDetails(validation.checks)
                              }
                            >
                              {t('dataProductDetails.viewChecks')}
                            </Button>
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() =>
                                showLogsModal(validation.details?.logs)
                              }
                              className="ml-2"
                            >
                              {t('dataProductDetails.viewLogs')}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  !isHistoryLoading && (
                    <p className="text-sm text-gray-700">
                      {t('dataProductDetails.noValidationHistory')}
                    </p>
                  )
                )}
              </div>
            )}
          </div>
        </Card>
      )}
      {(selectedLogs || selectedChecks) && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold">
                {selectedLogs
                  ? t('dataProductDetails.logsModalTitle')
                  : t('dataProductDetails.checksModalTitle')}
              </h2>
              <button
                onClick={closeModal}
                className="text-gray-500 hover:text-gray-700"
              >
                <XCircleIcon className="w-6 h-6" />
              </button>
            </div>
            {selectedLogs && (
              <pre className="bg-gray-100 p-4 rounded-md text-sm overflow-x-auto">
                {JSON.stringify(selectedLogs, null, 2)}
              </pre>
            )}
            {selectedChecks && (
              <div className="space-y-2">
                {selectedChecks.map((check, index) => (
                  <div
                    key={index}
                    className={`flex items-start space-x-2 p-2 rounded-md ${
                      check.result === 'failed' || check.result === 'error'
                        ? 'bg-red-50 border-l-4 border-red-400'
                        : ''
                    }`}
                  >
                    {check.result === 'passed' ? (
                      <CheckCircleIcon className="text-green-500 w-5 h-5 mt-0.5" />
                    ) : (
                      <XCircleIcon className="text-red-500 w-5 h-5 mt-0.5" />
                    )}
                    <div>
                      <p className="text-sm font-medium text-gray-900">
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
            <div className="mt-4 flex justify-end">
              <Button size="sm" variant="secondary" onClick={closeModal}>
                {t('dataProductDetails.closeModal')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
