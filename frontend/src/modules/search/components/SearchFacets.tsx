import { useTranslation } from 'react-i18next';
import Button from '@/common/components/ui/Button';
import { cn } from '@/common/utils';
import type { SearchFacets as Facets, SearchHitType } from '../interface';
import {
  facetOptions,
  type FacetFilters,
  type FacetOption,
} from '../utils/facets';
import { HIT_TYPE_LABEL_KEYS } from './hitTypes';

interface SearchFacetsProps {
  facets: Facets;
  filters: FacetFilters;
  onChange: (filters: FacetFilters) => void;
  /**
   * The facets belong to an earlier answer while the next one loads: they
   * stay readable, but no option can be chosen from counts about to change.
   */
  disabled?: boolean;
  /** Leave the type section out where the page asks for one type only. */
  showTypes?: boolean;
}

const toggle = (values: string[], value: string) =>
  values.includes(value)
    ? values.filter((v) => v !== value)
    : [...values, value];

function FacetSection({
  title,
  options,
  isActive,
  onSelect,
  disabled,
}: {
  title: string;
  options: FacetOption[];
  isActive: (value: string) => boolean;
  onSelect: (value: string) => void;
  disabled: boolean;
}) {
  if (!options.length) return null;
  return (
    <div className="flex flex-col gap-1">
      <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
        {title}
      </div>
      {options.map((option) => {
        const active = isActive(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onSelect(option.value)}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors disabled:cursor-wait disabled:opacity-60',
              active
                ? 'bg-primary-50 font-medium text-primary'
                : 'text-gray-700 hover:bg-gray-50'
            )}
          >
            <span className="truncate">{option.label}</span>
            <span
              className={cn(
                'flex-shrink-0 text-xs',
                active ? 'text-primary' : 'text-gray-400'
              )}
            >
              {option.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The facets of a response as filters. Types and tags take several values,
 * the domain and the owner one each; what each option submits is decided in
 * facetOptions (the owner by username, as the endpoint resolves it).
 */
export default function SearchFacets({
  facets,
  filters,
  onChange,
  disabled = false,
  showTypes = true,
}: SearchFacetsProps) {
  const { t } = useTranslation();
  const options = facetOptions(facets, filters, (type) =>
    t(HIT_TYPE_LABEL_KEYS[type])
  );
  const activeCount =
    filters.types.length +
    filters.tags.length +
    (filters.domain ? 1 : 0) +
    (filters.owner ? 1 : 0);

  return (
    <div
      aria-busy={disabled}
      className="flex flex-col gap-5 rounded-[16px] border border-tremor-border bg-white p-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-900">
          {t('search.facets.title')}
        </h2>
        {activeCount > 0 && (
          <Button
            variant="link"
            size="sm"
            disabled={disabled}
            onClick={() =>
              onChange({ types: [], domain: '', tags: [], owner: '' })
            }
          >
            {t('search.facets.clear')}
          </Button>
        )}
      </div>
      <FacetSection
        title={t('search.facets.type')}
        options={showTypes ? options.types : []}
        isActive={(value) => filters.types.includes(value as SearchHitType)}
        onSelect={(value) =>
          onChange({
            ...filters,
            types: toggle(filters.types, value) as SearchHitType[],
          })
        }
        disabled={disabled}
      />
      <FacetSection
        title={t('search.facets.domain')}
        options={options.domain}
        isActive={(value) => filters.domain === value}
        onSelect={(value) =>
          onChange({
            ...filters,
            domain: filters.domain === value ? '' : value,
          })
        }
        disabled={disabled}
      />
      <FacetSection
        title={t('search.facets.tags')}
        options={options.tags}
        isActive={(value) => filters.tags.includes(value)}
        onSelect={(value) =>
          onChange({ ...filters, tags: toggle(filters.tags, value) })
        }
        disabled={disabled}
      />
      <FacetSection
        title={t('search.facets.owner')}
        options={options.owner}
        isActive={(value) => filters.owner === value}
        onSelect={(value) =>
          onChange({ ...filters, owner: filters.owner === value ? '' : value })
        }
        disabled={disabled}
      />
    </div>
  );
}
