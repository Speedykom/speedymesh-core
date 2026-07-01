import { useTranslation } from 'react-i18next';
import { useCallback, useEffect } from 'react';
import type {
  DataProduct,
  Tag,
} from '@/modules/data-product/interface';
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

  const formattedLastUpdate = dataProduct.last_update
    ? new Date(dataProduct.last_update).toLocaleDateString()
    : '—';

  return (
    <section className="flex flex-col gap-4">
      {/* Row 1: DATA PIPELINE | ACCESS TYPE */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-2">
          <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
            {t('dataProductDetails.secondCardDataPipelineLabel')}
          </p>
          <p className="text-sm font-semibold text-[#0b0b0b]">
            {dataProduct.data_pipeline || '—'}
          </p>
        </div>

        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-2">
          <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
            {t('dataProductDetails.firstCardAccessTypeLabel')}
          </p>
          <p className="text-sm font-semibold text-[#0b0b0b] capitalize">
            {dataProduct.access_type || '—'}
          </p>
        </div>
      </div>

      {/* Row 2: DESCRIPTION with PURPOSE / LIMITATIONS / USAGE */}
      <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-3">
        <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
          {t('dataProductDetails.firstCardDescriptionLabel')}
        </p>
        {dataProduct.description ? (
          <div className="border-t border-[#ebe6e8] pt-4 grid grid-cols-3 gap-6">
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                {t('dataProductDetails.descriptionPurpose')}
              </p>
              <p className="text-sm text-[#0b0b0b] leading-relaxed">
                {dataProduct.description.purpose || '—'}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                {t('dataProductDetails.descriptionLimitations')}
              </p>
              <p className="text-sm text-[#0b0b0b] leading-relaxed">
                {dataProduct.description.limitations || '—'}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                {t('dataProductDetails.descriptionUsage')}
              </p>
              <p className="text-sm text-[#0b0b0b] leading-relaxed">
                {dataProduct.description.usage || '—'}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-[#717171] border-t border-[#ebe6e8] pt-4">—</p>
        )}
      </div>

      {/* Row 3: LAST UPDATE */}
      <div className="bg-white border border-[#ebe6e8] rounded-lg p-6 flex flex-col gap-2">
        <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
          {t('common.lastUpdate') || 'Last Update'}
        </p>
        <p className="text-sm font-semibold text-[#0b0b0b]">{formattedLastUpdate}</p>
      </div>

      {/* Row 4: TAGS — only rendered when there are tags */}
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
