import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { useCallback, useEffect } from 'react';
import type { DataProduct, Tag } from '@/modules/data-product/interface';
import { useDagSchedule } from '@/modules/process/hooks/useDagSchedule';
import { NO_SCHEDULE_LABEL } from '@/common/utils/schedule';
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
  const { formatDate } = useDateFormat();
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

  const dagSchedule = useDagSchedule(dataProduct.name);
  const formattedNextExecution =
    dagSchedule.state !== 'ready'
      ? NO_SCHEDULE_LABEL
      : dagSchedule.nextRun === null || dagSchedule.nextRun === undefined
        ? t('dataProductDetails.nextExecutionOnceText')
        : new Date(dagSchedule.nextRun).toLocaleDateString();
  const scheduleInterval = dagSchedule.scheduleLabel;

  const { data: tagsData } = useGetTagsQuery();
  const availableTags: Tag[] =
    tagsData && Array.isArray(tagsData.tags) ? tagsData.tags : [];
  const dataProductTags = availableTags.filter((tag) =>
    dataProduct.tags.includes(tag.id)
  );

  const formattedLastUpdate = formatDate(dataProduct.last_update);
  const formattedCreatedAt = formatDate(dataProduct.creation_date);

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
      <Section title={t('common.overview')}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div className="border border-hairline rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-muted">
              {t('dataProductDetails.firstCardVisibilityLabel')}
            </span>
            <span className="text-[14px] font-medium leading-5 text-ink capitalize">
              {dataProduct.access_type || '—'}
            </span>
          </div>
          <div className="border border-hairline rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-muted">
              {t('dataProductDetails.domainLabel') || 'Domain'}
            </span>
            <span className="text-[14px] font-medium leading-5 text-ink">
              {dataProduct.domain_name || '—'}
            </span>
          </div>
          <div className="border border-hairline rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-muted">
              {t('analyticsDataModel.createdAt') || 'Created at'}
            </span>
            <span className="text-[14px] font-medium leading-5 text-ink">
              {formattedCreatedAt}
            </span>
          </div>
          <div className="border border-hairline rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-muted">
              {t('analyticsDataModel.totalSize') || 'Total Size'}
            </span>
            <span className="text-[14px] font-medium leading-5 text-ink">
              {formattedSize}
            </span>
          </div>
          <div className="border border-hairline rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-muted">
              {t('analyticsDataModel.records') || 'Records'}
            </span>
            <span className="text-[14px] font-medium leading-5 text-ink">
              {formattedRecords}
            </span>
          </div>
          <div className="border border-hairline rounded-[8px] p-4 flex flex-col gap-2">
            <span className="text-[12px] font-semibold leading-4 text-muted">
              {t('common.lastUpdate')}
            </span>
            <span className="text-[14px] font-medium leading-5 text-ink">
              {formattedLastUpdate}
            </span>
          </div>
        </div>
      </Section>

      {/* Row 1b: SCHEDULE INTERVAL | NEXT EXECUTION (Airflow DAG info) */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-hairline rounded-lg p-6 flex flex-col gap-2">
          <p className="text-xs font-semibold text-muted uppercase tracking-wide">
            {t('dataProductDetails.secondCardScheduleIntervalLabel')}
          </p>
          <p className="text-sm font-semibold text-ink">
            {scheduleInterval || '—'}
          </p>
          {dagSchedule.state === 'restricted' && (
            <p className="text-[11px] text-muted">
              {t('dataProductDetails.scheduleRestrictedHint')}
            </p>
          )}
        </div>

        <div className="bg-white border border-hairline rounded-lg p-6 flex flex-col gap-2">
          <p className="text-xs font-semibold text-muted uppercase tracking-wide">
            {t('dataProductDetails.secondCardNextExecutionLabel')}
          </p>
          <p className="text-sm font-semibold text-ink">
            {formattedNextExecution}
          </p>
        </div>
      </div>

      {/* Row 2: DESCRIPTION with PURPOSE / LIMITATIONS / USAGE */}
      <Section title={t('dataProductDetails.firstCardDescriptionLabel')}>
        {dataProduct.description ? (
          <div className="divide-y divide-hairline">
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
                <p className="text-xs font-semibold text-muted">{label}</p>
                <p className="text-[14px] font-medium leading-5 text-ink">
                  {value || '—'}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted pt-4">—</p>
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
