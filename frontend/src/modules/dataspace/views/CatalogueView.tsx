import { useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { Globe, CheckCircle2, Send, Lock } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import EntityCard from '@/common/components/ui/EntityCard';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import GridListToggle from '@/common/components/ui/GridListToggle';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { Status } from '@/common/components/ui/Status';
import { SearchInput } from '@/common/components/ui/SearchInput';
import Tabs from '@/common/components/ui/Tabs';
import { formatRelativeTime } from '@/common/utils/datetime';
import {
  useCatalogueAssets,
  useDataspaces,
  useMyRequests,
  useDataspaceTabs,
} from '../hooks';

export default function CatalogueView() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data: assets, isLoading } = useCatalogueAssets();
  const { data: dataspaces } = useDataspaces();
  const { data: myRequests } = useMyRequests();
  const dsTabs = useDataspaceTabs();

  const requestedAssetIds = useMemo(
    () => new Set((myRequests ?? []).map((r) => r.catalogueAssetId)),
    [myRequests]
  );

  const [search, setSearch] = useState('');
  const [dataspaceFilter, setDataspaceFilter] = useState<string>('all');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const domains = useMemo(() => {
    const all = new Set((assets ?? []).map((a) => a.domain));
    return Array.from(all).sort();
  }, [assets]);

  const filtered = useMemo(() => {
    const list = assets ?? [];
    return list.filter((a) => {
      if (dataspaceFilter !== 'all' && a.dataspaceId !== dataspaceFilter)
        return false;
      if (domainFilter !== 'all' && a.domain !== domainFilter) return false;
      if (onlyAvailable && requestedAssetIds.has(a.id)) return false;
      if (search) {
        const s = search.toLowerCase();
        return (
          a.name.toLowerCase().includes(s) ||
          a.description.toLowerCase().includes(s) ||
          a.providerOrg.toLowerCase().includes(s) ||
          a.tags.some((t) => t.toLowerCase().includes(s))
        );
      }
      return true;
    });
  }, [
    assets,
    dataspaceFilter,
    domainFilter,
    onlyAvailable,
    requestedAssetIds,
    search,
  ]);

  const activeFiltersCount =
    (dataspaceFilter !== 'all' ? 1 : 0) +
    (domainFilter !== 'all' ? 1 : 0) +
    (onlyAvailable ? 1 : 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.catalogue.title')}
        subtitle={t('dataspace.catalogue.subtitle')}
        className="mb-0"
      />
      {dsTabs && <Tabs {...dsTabs} className="mb-0" />}

      {/* Toolbar: search + filter + view toggle */}
      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('dataspace.catalogue.searchPlaceholder')}
          className="flex-1"
        />
        <FilterPanel
          label={t('dataspace.catalogue.filtersLabel')}
          clearLabel={t('dataspace.catalogue.clearAll')}
          activeCount={activeFiltersCount}
          onClear={() => {
            setDataspaceFilter('all');
            setDomainFilter('all');
            setOnlyAvailable(false);
          }}
          sections={[
            {
              type: 'radio-list',
              label: t('dataspace.catalogue.dataspaceLabel'),
              value: dataspaceFilter,
              onChange: setDataspaceFilter,
              options: [
                { value: 'all', label: t('dataspace.catalogue.allDataspaces') },
                ...(dataspaces ?? []).map((d) => ({
                  value: d.id,
                  label: d.name,
                })),
              ],
            },
            {
              type: 'radio-list',
              label: t('dataspace.catalogue.domainLabel'),
              value: domainFilter,
              onChange: setDomainFilter,
              options: [
                { value: 'all', label: t('dataspace.catalogue.allDomains') },
                ...domains.map((d) => ({ value: d, label: d })),
              ],
            },
            {
              type: 'chip-group',
              label: t('dataspace.catalogue.availabilityLabel'),
              value: onlyAvailable ? 'not-requested' : 'all',
              onChange: (v) => setOnlyAvailable(v === 'not-requested'),
              options: [
                { value: 'all', label: t('dataspace.catalogue.all') },
                {
                  value: 'not-requested',
                  label: t('dataspace.catalogue.notYetRequested'),
                },
              ],
            },
          ]}
        />
        <GridListToggle value={viewMode} onChange={setViewMode} />
      </div>

      {isLoading ? (
        <PageLoader />
      ) : search && filtered.length === 0 ? (
        // An active search always gets its own "no match" message, even if the
        // underlying catalogue itself is empty — searching is a distinct intent
        // from "nothing has been shared with us at all".
        <EmptyState
          icon={Globe}
          title={t('dataspace.catalogue.noAssetsMatchSearch', { search })}
          description={t('dataspace.catalogue.tryAdjusting')}
        />
      ) : (assets ?? []).length === 0 ? (
        // Nothing to see even with filters cleared — different from "your filters matched
        // nothing," and not "all assets" being empty either: no provider has shared
        // anything visible to this organization yet.
        <EmptyState
          icon={Globe}
          title={t('dataspace.catalogue.noAssetsYet')}
          description={t('dataspace.catalogue.noAssetsYetDescription')}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Globe}
          title={t('dataspace.catalogue.noAssetsMatchFilters')}
          description={t('dataspace.catalogue.tryAdjusting')}
        />
      ) : (
        <div>
          <p className="text-xs text-[#6b7280] mb-3">
            {t('dataspace.catalogue.assetsAvailableAcross', {
              count: filtered.length,
              dataspaceCount: new Set(filtered.map((a) => a.dataspaceId)).size,
            })}
          </p>
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
                : 'flex flex-col gap-3'
            }
          >
            {filtered.map((a) => {
              const alreadyRequested = requestedAssetIds.has(a.id);
              return (
                <EntityCard
                  key={a.id}
                  variant={viewMode}
                  title={a.name}
                  status={
                    alreadyRequested ? (
                      <Status
                        status="accepted"
                        label={t('dataspace.catalogue.requested')}
                      />
                    ) : a.visibleToOrgs ? (
                      <Status
                        status="unknown"
                        label={t('dataspace.catalogue.restricted')}
                        icon={<Lock className="h-3 w-3 flex-shrink-0" />}
                      />
                    ) : undefined
                  }
                  metadata={
                    viewMode === 'list'
                      ? [
                          {
                            label: t('dataspace.catalogue.provider'),
                            value: a.providerOrg,
                          },
                          {
                            label: t('dataspace.catalogue.dataspaceLabel'),
                            value: a.dataspaceName,
                          },
                          {
                            label: t('dataspace.catalogue.domainLabel'),
                            value: a.domain,
                          },
                          {
                            label: t('dataspace.catalogue.updated'),
                            value: formatRelativeTime(a.lastUpdatedAt),
                          },
                        ]
                      : [
                          {
                            label: t('dataspace.catalogue.provider'),
                            value: a.providerOrg,
                          },
                          {
                            label: t('dataspace.catalogue.domainLabel'),
                            value: a.domain,
                          },
                          {
                            label: t('dataspace.catalogue.format'),
                            value: a.format,
                          },
                          {
                            label: t('dataspace.catalogue.updated'),
                            value: formatRelativeTime(a.lastUpdatedAt),
                          },
                        ]
                  }
                  onClick={() => router.push(`/dataspace/catalogue/${a.id}`)}
                  primaryAction={
                    alreadyRequested
                      ? undefined
                      : {
                          label: t('dataspace.catalogue.requestAccess'),
                          icon: <Send className="w-4 h-4" />,
                          onClick: () =>
                            router.push(`/dataspace/catalogue/${a.id}`),
                        }
                  }
                  secondaryAction={
                    alreadyRequested ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          router.push('/dataspace/my-requests');
                        }}
                        className={
                          viewMode === 'list'
                            ? 'flex items-center justify-center gap-2 h-9 w-[168px] border border-emerald-200 bg-emerald-50 text-emerald-700 text-[13px] font-medium rounded-[6px] hover:bg-emerald-100 transition-colors whitespace-nowrap'
                            : 'flex-1 flex items-center justify-center gap-2 h-9 px-4 border border-emerald-200 bg-emerald-50 text-emerald-700 text-[14px] font-medium rounded-[6px] hover:bg-emerald-100 transition-colors'
                        }
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {t('dataspace.catalogue.viewRequest')}
                      </button>
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
