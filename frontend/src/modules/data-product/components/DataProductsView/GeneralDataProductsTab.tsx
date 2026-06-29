import { useTranslation } from 'react-i18next';
import { useCallback, useEffect } from 'react';
import type {
  DataProduct,
  Tag,
  TeamMember,
} from '@/modules/data-product/interface';
import { useGetDagByIdQuery } from '@/modules/process/process';
import {
  dataProductApi,
  useGetTagsQuery,
} from '@/modules/data-product/data-product';
import { useSelector } from 'react-redux';
import { selectCurrentUser } from '@/modules/auth/auth';
import { useDispatch } from 'react-redux';
import { useWebSocket } from '@/common/websocket/WebSocketProvider';
import { useState } from 'react';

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
  const [, setIsValidationPending] = useState(false);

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
    if (!currentUser?.id || !dataProduct?.id || !isConnected) return;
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

  const { data: tagsData } = useGetTagsQuery();
  const availableTags: Tag[] =
    tagsData && Array.isArray(tagsData.tags) ? tagsData.tags : [];
  const dataProductTags = availableTags.filter((tag) =>
    dataProduct.tags.includes(tag.id)
  );

  const { data: dagData } = useGetDagByIdQuery(dataProduct.name);
  const formattedNextExecution =
    dagData?.next_dagrun === null || dagData?.next_dagrun === undefined
      ? t('dataProductDetails.nextExecutionOnceText')
      : new Date(dagData.next_dagrun).toLocaleDateString();
  const scheduleInterval = dagData?.schedule_interval?.value;

  const ownerName =
    dataProduct.team?.members?.find((m: TeamMember) => m.role === 'owner')
      ?.name ?? t('common.notSet');

  const formattedLastUpdate = dataProduct.last_update
    ? new Date(dataProduct.last_update).toLocaleDateString()
    : '-';

  return (
    <section className="flex flex-col gap-4">
      {/* Row 1: NAME | DATA PIPELINE | TOTAL CONSUMERS */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-2">
          <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
            {t('dataProductDetails.firstCardNameLabel')}
          </p>
          <p className="text-lg font-bold text-[#0b0b0b]">{dataProduct.name}</p>
        </div>

        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-1">
          <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
            {t('dataProductDetails.secondCardDataPipelineLabel')}
          </p>
          <p className="text-sm font-semibold text-[#0b0b0b] mt-1">
            {dataProduct.data_pipeline}
          </p>
          {scheduleInterval && (
            <p className="text-xs text-[#717171]">
              {t('dataProductDetails.secondCardScheduleIntervalLabel')}:{' '}
              {scheduleInterval}
            </p>
          )}
        </div>

        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-2">
          <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
            {t('dataProductDetails.thirdCardTotalConsumersLabel')}
          </p>
          <p className="text-sm font-semibold text-[#0b0b0b]">
            {dataProduct.consumers}
          </p>
        </div>
      </div>

      {/* Row 2: DESCRIPTION with PURPOSE / LIMITATIONS / USAGE */}
      <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-3">
        <p className="text-sm font-semibold text-[#0b0b0b] uppercase tracking-wide">
          {t('dataProductDetails.firstCardDescriptionLabel')}
        </p>
        {dataProduct.description && (
          <div className="border-t border-[#ebe6e8] pt-4 grid grid-cols-3 gap-4">
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                {t('dataProductDetails.descriptionPurpose')}
              </p>
              <p className="text-sm text-[#0b0b0b]">
                {dataProduct.description.purpose}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                {t('dataProductDetails.descriptionLimitations')}
              </p>
              <p className="text-sm text-[#0b0b0b]">
                {dataProduct.description.limitations}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                {t('dataProductDetails.descriptionUsage')}
              </p>
              <p className="text-sm text-[#0b0b0b]">
                {dataProduct.description.usage}
              </p>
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
        )}
      </div>

      {/* Row 3: ACCESS TYPE | OWNER */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-2">
          <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
            {t('dataProductDetails.firstCardAccessTypeLabel')}
          </p>
          <p className="text-lg font-bold text-[#0b0b0b]">
            {dataProduct.access_type}
          </p>
        </div>

        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-2">
          <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
            {t('dataProductDetails.firstCardOwnerLabel')}
          </p>
          <p className="text-lg font-bold text-[#0b0b0b]">{ownerName}</p>
        </div>
      </div>

      {/* Row 4: NEXT EXECUTION */}
      <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-2">
        <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
          {t('dataProductDetails.secondCardNextExecutionLabel')}
        </p>
        <p className="text-sm text-[#0b0b0b]">{formattedNextExecution}</p>
        <p className="text-xs text-[#717171]">
          {scheduleInterval && (
            <>
              {t('dataProductDetails.secondCardScheduleIntervalLabel')}:{' '}
              {scheduleInterval} •{' '}
            </>
          )}
          {t('common.lastUpdate') || 'Last Update'}: {formattedLastUpdate}
        </p>
      </div>

      {/* Row 5: TAGS — only rendered when there are tags */}
      {dataProductTags.length > 0 && (
        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-3">
          <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
            {t('dataProductDetails.secondCardTagsLabel')}
          </p>
          <div className="flex flex-wrap gap-2">
            {dataProductTags.map((tag) => (
              <span
                key={tag.id}
                className="px-3 py-1 text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded-full"
              >
                {tag.name}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
