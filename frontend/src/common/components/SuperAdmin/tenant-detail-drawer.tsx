import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { ShieldCheck, ShieldOff, Clock, Redo2 } from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import InfoTooltip from '@/common/components/ui/InfoTooltip';
import type { SovereignTenant } from '@/modules/tenant-mgmt/interface';
import TenantDidValue from './tenant-did-value';
import TenantDidTier from './tenant-did-tier';

interface TenantDetailDrawerProps {
  tenant: SovereignTenant | null;
  onClose: () => void;
  onRetry?: (id: string) => void;
  isRetrying?: boolean;
}

function Field({
  label,
  tooltip,
  children,
}: {
  label: string;
  tooltip?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="inline-flex items-center gap-1.5 text-[12px] uppercase tracking-wide text-gray-400">
        {label}
        {tooltip && <InfoTooltip content={tooltip} />}
      </span>
      <div className="text-[14px] text-gray-800">{children}</div>
    </div>
  );
}

export default function TenantDetailDrawer({
  tenant,
  onClose,
  onRetry,
  isRetrying = false,
}: TenantDetailDrawerProps) {
  const { t } = useTranslation();
  const { formatDateTime } = useDateFormat();

  return (
    <Modal isOpen={tenant !== null} onClose={onClose} title={tenant?.org_name}>
      {tenant && (
        <div className="flex flex-col gap-6">
          <div
            className={`flex items-start gap-3 p-4 rounded-[10px] border ${
              tenant.provisioning_status === 'active'
                ? 'bg-emerald-50 border-emerald-200'
                : tenant.provisioning_status === 'suspended'
                  ? 'bg-gray-50 border-gray-200'
                  : 'bg-amber-50 border-amber-200'
            }`}
          >
            {tenant.provisioning_status === 'suspended' ? (
              <ShieldOff className="w-5 h-5 text-gray-500 flex-shrink-0 mt-0.5" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
            )}
            <p className="text-[13px] leading-5 text-gray-700">
              {tenant.provisioning_status === 'provisioning' &&
              tenant.vc_status === 'pending'
                ? t(
                    'sovereignTenants.detailDrawer.explanation.waitingForCredential'
                  )
                : t(
                    `sovereignTenants.detailDrawer.explanation.${tenant.provisioning_status}`
                  )}
            </p>
          </div>

          {tenant.provisioning_status === 'failed' &&
            tenant.provisioning_error && (
              <Field label={t('sovereignTenants.detailDrawer.failureLabel')}>
                <span
                  className="text-danger break-words"
                  data-testid="sovereign-tenant-failure-reason"
                >
                  {tenant.provisioning_error}
                </span>
              </Field>
            )}

          {tenant.provisioning_status === 'failed' && onRetry && (
            <div>
              <button
                type="button"
                onClick={() => onRetry(tenant.id)}
                disabled={isRetrying}
                data-testid="sovereign-tenant-detail-retry"
                className="inline-flex items-center gap-2 px-3 py-2 text-[13px] font-medium text-gray-700 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                <Redo2 size={14} />
                {t('sovereignTenants.retryBtn')}
              </button>
            </div>
          )}

          <Field
            label={t('sovereignTenants.detailDrawer.didLabel')}
            tooltip={t('sovereignTenants.didTooltip')}
          >
            {tenant.did ? (
              <TenantDidValue did={tenant.did} expanded />
            ) : (
              <span className="italic text-gray-400">
                {t('sovereignTenants.noDid')}
              </span>
            )}
          </Field>

          <Field
            label={t('sovereignTenants.detailDrawer.didTierLabel')}
            tooltip={t(`sovereignTenants.didTier.${tenant.did_tier}Tooltip`)}
          >
            <span className="inline-flex flex-wrap items-center gap-2">
              <TenantDidTier tier={tenant.did_tier} />
              {tenant.did_domain && (
                <span className="font-mono text-[12.5px] text-gray-500">
                  {tenant.did_domain}
                </span>
              )}
            </span>
          </Field>

          <Field
            label={t('sovereignTenants.detailDrawer.credentialLabel')}
            tooltip={t('sovereignTenants.vcStatusHeaderTooltip')}
          >
            {tenant.provisioning_status === 'failed' &&
            tenant.vc_status === 'pending'
              ? t('sovereignTenants.vcStatus.notIssued')
              : t(`sovereignTenants.vcStatus.${tenant.vc_status}`)}
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label={t('sovereignTenants.detailDrawer.createdLabel')}>
              <span className="flex items-center gap-1.5 text-gray-600">
                <Clock size={13} />
                {formatDateTime(tenant.created_at)}
              </span>
            </Field>
            {tenant.provisioned_at && (
              <Field
                label={t('sovereignTenants.detailDrawer.provisionedLabel')}
              >
                <span className="flex items-center gap-1.5 text-gray-600">
                  <Clock size={13} />
                  {formatDateTime(tenant.provisioned_at)}
                </span>
              </Field>
            )}
            {tenant.suspended_at && (
              <Field label={t('sovereignTenants.detailDrawer.suspendedLabel')}>
                <span className="flex items-center gap-1.5 text-gray-600">
                  <Clock size={13} />
                  {formatDateTime(tenant.suspended_at)}
                </span>
              </Field>
            )}
          </div>

          <div className="pt-4 border-t border-gray-100">
            <p className="text-[12.5px] text-gray-500 leading-5">
              {t('sovereignTenants.detailDrawer.howItWorks')}
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}
