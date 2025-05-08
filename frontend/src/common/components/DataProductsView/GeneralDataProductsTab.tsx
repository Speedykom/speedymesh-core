import { Badge, Card } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { useState, useEffect, useCallback } from 'react';
import {
  DataProduct,
  Tag,
  ValidationCheck,
} from '@/modules/data-product/interface';
import { useGetDagByIdQuery } from '@/modules/process/process';
import {
  useGetTagsQuery,
  useGetLatestValidationResultQuery,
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

  const handleValidationUpdate = useCallback(
    (payload: { data_product_id: string; validation_id: string }) => {
      if (payload.data_product_id === dataProduct.id) {
        setIsValidationPending(false);
        dispatch(
          dataProductApi.util.invalidateTags([
            { type: 'ValidationResult', id: payload.data_product_id },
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
              {validationResult.result === 'passed'
                ? t('dataProductDetails.validationPassed')
                : validationResult.result === 'failed'
                  ? t('dataProductDetails.validationFailed')
                  : validationResult.result === 'error'
                    ? t('dataProductDetails.validationError')
                    : t('dataProductDetails.validationUnknown')}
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
                    {(check.result === 'failed' || 'error') && check.reason && (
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
        </Card>
      )}
    </section>
  );
}
