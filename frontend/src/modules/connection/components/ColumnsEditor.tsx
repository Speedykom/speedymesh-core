import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Input from '@/common/components/ui/Input/Input';
import { ColumnType } from '../interface';

export interface EditableColumn {
  name: string;
  path: string;
  type?: ColumnType;
}

const COLUMN_TYPES: ColumnType[] = [
  'text',
  'number',
  'integer',
  'boolean',
  'date',
  'datetime',
];

interface ColumnsEditorProps {
  columns: EditableColumn[];
  onChange: (columns: EditableColumn[]) => void;
  /** A message per row index for the name, and one for the path. */
  nameError: (index: number) => string | undefined;
  pathError: (index: number) => string | undefined;
  namePlaceholder: string;
  pathPlaceholder: string;
}

/** The chosen columns of a FHIR or API pipeline: name, field path and type. */
export default function ColumnsEditor({
  columns,
  onChange,
  nameError,
  pathError,
  namePlaceholder,
  pathPlaceholder,
}: ColumnsEditorProps) {
  const { t } = useTranslation();
  const setColumn = (index: number, patch: Partial<EditableColumn>) =>
    onChange(columns.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  return (
    <>
      {columns.map((column, index) => (
        <div key={index} className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <Input
              aria-label={t('connections.fhir.columnName')}
              placeholder={namePlaceholder}
              value={column.name}
              onChange={(e) => setColumn(index, { name: e.target.value })}
              error={nameError(index)}
            />
          </div>
          <div className="flex-[2] min-w-0">
            <Input
              aria-label={t('connections.fhir.columnPath')}
              placeholder={pathPlaceholder}
              value={column.path}
              onChange={(e) => setColumn(index, { path: e.target.value })}
              error={pathError(index)}
            />
          </div>
          <Dropdown
            className="w-[124px] flex-shrink-0"
            ariaLabel={t('connections.columnType.label')}
            value={column.type ?? 'text'}
            onChange={(type: ColumnType) => setColumn(index, { type })}
            options={COLUMN_TYPES.map((type) => ({
              value: type,
              label: t(`connections.columnType.${type}`),
            }))}
          />
          <Button
            variant="ghost"
            icon={X}
            aria-label={t('connections.fhir.removeColumn')}
            onClick={() => onChange(columns.filter((_, i) => i !== index))}
          />
        </div>
      ))}
      <Button
        variant="neutral"
        size="sm"
        icon={Plus}
        className="self-start"
        onClick={() =>
          onChange([...columns, { name: '', path: '', type: 'text' }])
        }
      >
        {t('connections.fhir.addColumn')}
      </Button>
    </>
  );
}
