import { useTranslation } from 'react-i18next';
import { Check, ShieldCheck } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import type { Property } from '../interface';
import {
  hasIdentifierChecks,
  type IdentifierStandard,
} from '../utils/identifier-checks';

interface IdentifierChecksPanelProps {
  properties: Property[];
  onAdd: (standard: IdentifierStandard) => void;
}

const STANDARDS: IdentifierStandard[] = ['dhis2', 'fhir'];

/** Adds the checks a product's conformity badge looks for: the source
 * standard's identifiers are present and well formed in every row. */
export function IdentifierChecksPanel({
  properties,
  onAdd,
}: IdentifierChecksPanelProps) {
  const { t } = useTranslation();
  return (
    <div
      className="flex flex-col gap-3 rounded-[8px] border border-hairline p-4"
      data-testid="dc-identifier-checks"
    >
      <div className="flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 mt-0.5 text-primary shrink-0" />
        <div className="flex flex-col gap-0.5">
          <p className="text-[13px] font-medium text-ink">
            {t('conformity.identifierChecks.title')}
          </p>
          <p className="text-[12.5px] text-muted">
            {t('conformity.identifierChecks.hint')}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {STANDARDS.map((standard) =>
          hasIdentifierChecks(properties, standard) ? (
            <span
              key={standard}
              className="inline-flex items-center gap-1.5 text-[12.5px] text-success"
            >
              <Check className="w-3.5 h-3.5" />
              {t(`conformity.identifierChecks.added.${standard}`)}
            </span>
          ) : (
            <Button
              key={standard}
              variant="secondary"
              size="sm"
              data-testid={`dc-identifier-checks-${standard}`}
              onClick={() => onAdd(standard)}
            >
              {t(`conformity.identifierChecks.add.${standard}`)}
            </Button>
          )
        )}
      </div>
    </div>
  );
}
