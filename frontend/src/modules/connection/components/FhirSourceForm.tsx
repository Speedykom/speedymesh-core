import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Input from '@/common/components/ui/Input/Input';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import ColumnsEditor from './ColumnsEditor';
import { useTestConnectionMutation } from '../connection';
import { Connection } from '../interface';
import {
  COMMON_RESOURCES,
  FhirColumn,
  columnProblems,
  isResourceType,
  isValidSearch,
  suggestedColumns,
} from '../utils/fhirColumns';

/** "Use the template as it is": no saved connection, edited in Hop. */
export const FHIR_NO_CONNECTION = 'manual';

export interface FhirSource {
  connectionId: string | null;
  resource: string;
  search: string;
  columns: FhirColumn[];
}

export const initialFhirSource = (): FhirSource => ({
  connectionId: null,
  resource: 'Patient',
  search: '',
  columns: suggestedColumns('Patient'),
});

interface FhirSourceFormProps {
  connections: Connection[];
  value: FhirSource;
  onChange: (value: FhirSource) => void;
}

const labelClass = 'block text-[13px] font-medium text-ink mb-1.5';

export default function FhirSourceForm({
  connections,
  value,
  onChange,
}: FhirSourceFormProps) {
  const { t } = useTranslation();
  const [testConnection, { isLoading: loadingTypes }] =
    useTestConnectionMutation();
  const [resourceTypes, setResourceTypes] = useState<string[]>([]);
  const [typesError, setTypesError] = useState(false);

  const usingConnection =
    !!value.connectionId && value.connectionId !== FHIR_NO_CONNECTION;
  const set = (patch: Partial<FhirSource>) => onChange({ ...value, ...patch });

  // The resource types this server supports, from its CapabilityStatement
  // (the saved connection's test reads it).
  useEffect(() => {
    setResourceTypes([]);
    setTypesError(false);
    if (!usingConnection || !value.connectionId) return;
    testConnection({ id: value.connectionId })
      .unwrap()
      .then((result) => {
        const types = (result.details?.resourceTypes as string[]) ?? [];
        setResourceTypes(types);
        setTypesError(!result.ok || types.length === 0);
      })
      .catch(() => setTypesError(true));
  }, [value.connectionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const resources = resourceTypes.length ? resourceTypes : COMMON_RESOURCES;
  const problems = columnProblems(value.columns);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <label className={labelClass}>{t('connections.picker.label')}</label>
          <Link
            href="/pipelines?tab=connections"
            className="text-[13px] font-medium text-primary hover:underline"
          >
            {t('connections.picker.manage')}
          </Link>
        </div>
        <Dropdown
          data-testid="fhir-connection-select"
          placeholder={t('connections.fhir.connectionPlaceholder')}
          value={value.connectionId}
          onChange={(connectionId: string) => set({ connectionId })}
          options={[
            ...connections.map((c) => ({
              value: c.id,
              label: c.name,
              description: c.summary,
            })),
            {
              value: FHIR_NO_CONNECTION,
              label: t('connections.fhir.noConnection'),
            },
          ]}
        />
        <p className="text-[12.5px] text-tremor-content">
          {usingConnection
            ? t('connections.fhir.usingSaved')
            : t('connections.fhir.editInHop')}
        </p>
      </div>

      {usingConnection && (
        <>
          <div>
            <label className={labelClass}>
              {t('connections.fhir.resource')}{' '}
              <span className="text-danger">*</span>
            </label>
            <Dropdown
              data-testid="fhir-resource-select"
              searchable
              loading={loadingTypes}
              value={value.resource || null}
              onChange={(resource: string) =>
                set({ resource, columns: suggestedColumns(resource) })
              }
              options={resources.map((r) => ({ value: r, label: r }))}
            />
            {typesError && (
              <p className="mt-1 text-[12.5px] text-tremor-content">
                {t('connections.fhir.typesUnavailable')}
              </p>
            )}
          </div>

          <Input
            id="fhir-search"
            label={t('connections.fhir.search')}
            placeholder="status=completed&date=ge2026-01-01"
            hint={t('connections.fhir.searchHint')}
            value={value.search}
            onChange={(e) => set({ search: e.target.value })}
            error={
              isValidSearch(value.search)
                ? undefined
                : t('connections.fhir.searchInvalid')
            }
          />

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <label className={labelClass}>
                {t('connections.fhir.columns')}
              </label>
              <Button
                variant="ghost"
                size="sm"
                icon={Sparkles}
                onClick={() =>
                  set({ columns: suggestedColumns(value.resource) })
                }
                disabled={!suggestedColumns(value.resource).length}
              >
                {t('connections.fhir.useSuggested')}
              </Button>
            </div>
            <p className="text-[12.5px] text-tremor-content">
              {t('connections.fhir.columnsHint')}
            </p>
            <ColumnsEditor
              columns={value.columns}
              onChange={(columns) => set({ columns })}
              namePlaceholder="vaccine"
              pathPlaceholder="vaccineCode.coding[0].display"
              nameError={(index) =>
                problems[index] && problems[index] !== 'path'
                  ? t(`connections.fhir.problem.${problems[index]}`)
                  : undefined
              }
              pathError={(index) =>
                problems[index] === 'path'
                  ? t('connections.fhir.problem.path')
                  : undefined
              }
            />
          </div>

          <InlineAlert variant="info" message={t('connections.fhir.limits')} />
        </>
      )}
    </div>
  );
}

/** Whether the form can be submitted as it is. */
export function fhirSourceIsValid(value: FhirSource): boolean {
  if (!value.connectionId || value.connectionId === FHIR_NO_CONNECTION) {
    return true;
  }
  return (
    isResourceType(value.resource) &&
    isValidSearch(value.search) &&
    Object.keys(columnProblems(value.columns)).length === 0
  );
}
