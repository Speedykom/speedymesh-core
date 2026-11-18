import { useTranslation } from 'react-i18next';
import type { DidTier } from '@/modules/tenant-mgmt/interface';

interface TenantDidTierProps {
  tier: DidTier;
}

/** Whether the organization's DID is on a domain it controls, or the host's fallback (not portable). */
export default function TenantDidTier({ tier }: TenantDidTierProps) {
  const { t } = useTranslation();
  const portable = tier === 'own_domain';

  return (
    <span
      data-testid="tenant-did-tier"
      title={t(`sovereignTenants.didTier.${tier}Tooltip`)}
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium ${
        portable
          ? 'bg-emerald-50 text-emerald-700'
          : 'bg-amber-50 text-amber-700'
      }`}
    >
      {t(`sovereignTenants.didTier.${tier}`)}
    </span>
  );
}
