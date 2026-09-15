import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';

export default function TenantExplainerBanner() {
  const { t } = useTranslation();

  return (
    <div className="flex items-start gap-3 px-4 py-3 bg-blue-50 border border-blue-200 rounded-[10px]">
      <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
      <p className="text-[13px] text-blue-800 leading-5">
        {t('sovereignTenants.explainerBanner')}
      </p>
    </div>
  );
}
