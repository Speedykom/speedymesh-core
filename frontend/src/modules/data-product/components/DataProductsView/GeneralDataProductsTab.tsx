import { useTranslation } from 'react-i18next';
import { useCallback, useEffect } from 'react';
import type { DataProduct, Tag } from '@/modules/data-product/interface';
import {
  dataProductApi,
  useGetTagsQuery,
  useGetDataProductHasDataQuery,
  useGetDataProductPreviewQuery,
} from '@/modules/data-product/data-product';
import { useSelector } from 'react-redux';
import { selectCurrentUser } from '@/modules/auth/auth';
import { useDispatch } from 'react-redux';
import { useWebSocket } from '@/common/websocket/WebSocketProvider';
import Section from '@/common/components/ui/Section';

interface GeneralDataProductsProps {
  dataProduct: DataProduct;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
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
  const handleValidationUpdate = useCallback(
    (payload: { data_product_id: string; validation_id: string }) => {
      if (payload.data_product_id === dataProduct.id) {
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
    ? new Date(dataProduct.last_update).toLocaleDateString('en-GB')
    : '—';
  const formattedCreatedAt = dataProduct.creation_date
    ? new Date(dataProduct.creation_date).toLocaleDateString('en-GB')
    : '—';

  const { data: hasDataResp } = useGetDataProductHasDataQuery(
    { dataProductId: dataProduct.id },
    { skip: !dataProduct.id }
  );
  const { data: previewStats } = useGetDataProductPreviewQuery(
    { id: dataProduct.id },
    { skip: !dataProduct.id || !hasDataResp?.has_data }
  );
  const formattedSize =
    hasDataResp?.size != null ? formatBytes(hasDataResp.size) : '—';
  const formattedRecords = previewStats?.total_rows ?? '—';

  return (
    <section className="flex flex-col gap-4">
      {/* Row 1: ACCESS TYPE · DOMAIN · CREATED AT · TOTAL SIZE · RECORDS ·
          LAST UPDATE — merged into one Overview section, a balanced 2x3
          grid. Size/records come from the real MinIO/parquet data
          (SPEED-1096 retired the dead Druid segment info this used to try to
          read). */}
      <Section title={t('common.overview') || 'Overview'}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div className="border border-[#EBE6E8] rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-[#717171]">
              {t('dataProductDetails.firstCardAccessTypeLabel')}
            </span>
            <span className="text-[14px] font-medium leading-5 text-[#0B0B0B] capitalize">
              {dataProduct.access_type || '—'}
            </span>
          </div>
          <div className="border border-[#EBE6E8] rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-[#717171]">
              {t('dataProductDetails.domainLabel') || 'Domain'}
            </span>
            <span className="text-[14px] font-medium leading-5 text-[#0B0B0B]">
              {dataProduct.domain_name || '—'}
            </span>
          </div>
          <div className="border border-[#EBE6E8] rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-[#717171]">
              {t('analyticsDataModel.createdAt') || 'Created at'}
            </span>
            <span className="text-[14px] font-medium leading-5 text-[#0B0B0B]">
              {formattedCreatedAt}
            </span>
          </div>
          <div className="border border-[#EBE6E8] rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-[#717171]">
              {t('analyticsDataModel.totalSize') || 'Total Size'}
            </span>
            <span className="text-[14px] font-medium leading-5 text-[#0B0B0B]">
              {formattedSize}
            </span>
          </div>
          <div className="border border-[#EBE6E8] rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-[#717171]">
              {t('analyticsDataModel.records') || 'Records'}
            </span>
            <span className="text-[14px] font-medium leading-5 text-[#0B0B0B]">
              {formattedRecords}
            </span>
          </div>
          <div className="border border-[#EBE6E8] rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-[#717171]">
              {t('common.lastUpdate')}
            </span>
            <span className="text-[14px] font-medium leading-5 text-[#0B0B0B]">
              {formattedLastUpdate}
            </span>
          </div>
        </div>
      </Section>

      {/* Row 2: DESCRIPTION with PURPOSE / LIMITATIONS / USAGE */}
      <Section title={t('dataProductDetails.firstCardDescriptionLabel')}>
        {dataProduct.description ? (
          <div className="divide-y divide-[#EBE6E8]">
            {[
              {
                label: t('dataProductDetails.descriptionPurpose'),
                value: dataProduct.description.purpose,
              },
              {
                label: t('dataProductDetails.descriptionLimitations'),
                value: dataProduct.description.limitations,
              },
              {
                label: t('dataProductDetails.descriptionUsage'),
                value: dataProduct.description.usage,
              },
            ].map(({ label, value }) => (
              <div
                key={label}
                className="pt-4 pb-4 flex flex-col gap-1.5 last:pb-0"
              >
                <p className="text-xs font-semibold text-[#717171]">{label}</p>
                <p className="text-[14px] font-medium leading-5 text-[#0B0B0B]">
                  {value || '—'}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[#717171] pt-4">—</p>
        )}
      </Section>

      {/* Row 3: TAGS — only rendered when there are tags */}
      {dataProductTags.length > 0 && (
        <Section title={t('dataProductDetails.secondCardTagsLabel')}>
          <div className="flex flex-wrap gap-2">
            {dataProductTags.map((tag) => (
              <span
                key={tag.id}
                className="px-3 py-1 text-xs font-medium bg-primary/10 text-primary border border-primary/20 rounded-full"
              >
                {tag.name}
              </span>
            ))}
          </div>
        </Section>
      )}
    </section>
  );
}
