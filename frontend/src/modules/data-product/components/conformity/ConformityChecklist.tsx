import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { Conformity, ConformityItem } from '../../interface';

interface ConformityChecklistProps {
  conformity: Conformity;
  /** The contract the product's output is validated against. */
  contractId?: string;
}

const serverName = (server?: Record<string, string>) =>
  [
    server?.version || server?.fhirVersion,
    server?.systemName || server?.software,
  ]
    .filter(Boolean)
    .join(' · ');

/** What a conformity badge rests on, with what to do about each gap. */
export function ConformityChecklist({
  conformity,
  contractId,
}: ConformityChecklistProps) {
  const { t } = useTranslation();
  const { formatDateTime } = useDateFormat();
  const standard = t(`conformity.standard.${conformity.standard}`);

  const text = (item: ConformityItem) => {
    const state = item.ok
      ? 'ok'
      : item.key === 'run' && item.failed?.length
        ? 'failed'
        : item.key === 'source' && item.reason === 'no_reference'
          ? 'noReference'
          : item.key === 'source' && item.reason === 'unreadable'
            ? 'unreadable'
            : 'notOk';
    const key = `conformity.items.${item.key}.${state}`;
    return t(key, {
      standard,
      connection: item.connection ?? '',
      server: serverName(item.server),
      pipeline: item.pipeline ?? '',
      columns: (item.missing?.length ? item.missing : (item.failed ?? [])).join(
        ', '
      ),
    });
  };

  const fix = (item: ConformityItem) => {
    if (item.ok) return null;
    if (item.key === 'server') {
      return <Link href="/connections">{t('conformity.fix.server')}</Link>;
    }
    if (item.key === 'contract' && contractId) {
      return (
        <Link
          href={`/data-contracts/${contractId}?identifierChecks=${conformity.standard}`}
          data-testid="conformity-fix-contract"
        >
          {t('conformity.fix.contract', { standard })}
        </Link>
      );
    }
    if (item.key === 'source') {
      return <span>{t('conformity.fix.source')}</span>;
    }
    return null;
  };

  return (
    <div
      className="flex flex-col gap-3 rounded-[8px] border border-hairline p-4"
      data-testid="conformity-checklist"
    >
      <p className="text-[13px] text-muted">
        {t(`conformity.summary.${conformity.level}`, { standard })}
      </p>
      <ul className="flex flex-col gap-2">
        {(conformity.items ?? []).map((item) => (
          <li key={item.key} className="flex items-start gap-2 text-[13px]">
            {item.ok ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 text-success shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 mt-0.5 text-muted shrink-0" />
            )}
            <span className="flex flex-col gap-0.5">
              <span className="text-ink">{text(item)}</span>
              {fix(item) && (
                <span className="text-[12.5px] text-primary [&_a]:font-medium [&_a:hover]:underline">
                  {fix(item)}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {conformity.checkedAt && (
        <p className="text-[12px] text-muted">
          {t('conformity.checkedAt', {
            date: formatDateTime(conformity.checkedAt),
          })}
        </p>
      )}
    </div>
  );
}
