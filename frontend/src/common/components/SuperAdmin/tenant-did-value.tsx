import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Check } from 'lucide-react';
import { Tooltip } from 'react-tooltip';

function truncateMiddle(value: string, keep = 14) {
  if (value.length <= keep * 2 + 1) return value;
  return `${value.slice(0, keep)}…${value.slice(-keep)}`;
}

interface TenantDidValueProps {
  did: string;
  expanded?: boolean;
}

export default function TenantDidValue({
  did,
  expanded = false,
}: TenantDidValueProps) {
  const { t } = useTranslation();
  const tooltipId = useId();
  const [copied, setCopied] = useState(false);

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        data-tooltip-id={tooltipId}
        data-tooltip-content={t('sovereignTenants.didTooltip')}
        className="text-[12.5px] text-gray-500 font-mono break-all cursor-help"
      >
        {expanded ? did : truncateMiddle(did)}
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          navigator.clipboard.writeText(did);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        title={t('sovereignTenants.copyDid')}
        className="text-gray-400 hover:text-gray-600 flex-shrink-0"
      >
        {copied ? (
          <Check size={13} className="text-emerald-600" />
        ) : (
          <Copy size={13} />
        )}
      </button>
      <Tooltip
        id={tooltipId}
        place="top"
        className="!rounded-lg !bg-gray-900 !opacity-100 z-[10002]"
        style={{
          maxWidth: 260,
          whiteSpace: 'normal',
          wordBreak: 'break-word',
          fontSize: 12.5,
          lineHeight: '18px',
          padding: '8px 12px',
        }}
      />
    </span>
  );
}
