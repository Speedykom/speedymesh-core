import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Database } from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Pagination from '@/common/components/ui/Pagination';
import type { DataProduct } from '@/modules/data-product/interface';
import type { SearchResponse } from '@/modules/search/interface';
import type { SearchUrlState } from '@/modules/search/utils/url';
import { catalogCardFromHit } from '@/modules/search/utils/catalog';
import SearchFacets from '@/modules/search/components/SearchFacets';
import HitMatchLine from '@/modules/search/components/HitMatchLine';
import { hitMatch } from '@/modules/search/utils/match';
import CatalogCard from './CatalogCard';

interface CatalogSearchResultsProps {
  state: SearchUrlState;
  /** The latest answer, kept while the next one loads: the facets use it. */
  data?: SearchResponse;
  /** The answer to these very filters, or nothing while it loads: the cards use it. */
  currentData?: SearchResponse;
  isFetching: boolean;
  isError: boolean;
  viewMode: 'grid' | 'list';
  pageSize: number;
  pageSizeOptions: number[];
  onPageSizeChange: (pageSize: number) => void;
  onChange: (next: Partial<SearchUrlState>) => void;
  pendingIds: Set<string>;
  onRequestAccess: (product: Pick<DataProduct, 'id' | 'name'>) => void;
}

/**
 * The Data Catalog while a query is set: the facets of the answer beside
 * its data product hits as catalogue cards, with the count and the pages.
 */
export default function CatalogSearchResults({
  state,
  data,
  currentData,
  isFetching,
  isError,
  viewMode,
  pageSize,
  pageSizeOptions,
  onPageSizeChange,
  onChange,
  pendingIds,
  onRequestAccess,
}: CatalogSearchResultsProps) {
  const { t } = useTranslation();
  const hitCards = useMemo(
    () =>
      (currentData?.results ?? []).flatMap((hit) => {
        const card = catalogCardFromHit(hit);
        return card ? [{ card, hit }] : [];
      }),
    [currentData]
  );
  const total = currentData?.total ?? 0;

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      {data && (
        <aside className="w-full lg:w-64 lg:flex-shrink-0">
          <SearchFacets
            facets={data.facets}
            filters={state}
            onChange={(filters) => onChange({ ...filters, page: 1 })}
            disabled={!currentData}
            showTypes={false}
          />
        </aside>
      )}
      <section className="flex min-w-0 flex-1 flex-col gap-6">
        {/* ── Results count ── */}
        {currentData && total > 0 && (
          <p className="text-[14px] text-gray-500">
            {currentData.truncated
              ? // A truncated total is the bound plus one (501).
                t('search.countTruncated', { count: total - 1 })
              : t('dataCatalog.showingAll', { count: total })}
            {currentData.truncated && (
              <span className="block text-xs text-gray-400">
                {t('search.truncated')}
              </span>
            )}
          </p>
        )}

        {/* ── Grid / Empty state ── */}
        {isError ? (
          <p className="py-10 text-center text-sm text-danger">
            {t('search.error')}
          </p>
        ) : !currentData ? (
          <div className="bg-white rounded-[16px] border border-tremor-border min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        ) : hitCards.length === 0 ? (
          <EmptyState
            icon={Database}
            title={t('dataCatalog.noSearchResults', { query: state.q })}
            description={t('dataCatalog.tryDifferentSearch')}
          />
        ) : (
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5'
                : 'flex flex-col gap-3'
            }
          >
            {hitCards.map(({ card, hit }) => (
              <CatalogCard
                key={card.productId}
                productId={card.productId}
                name={card.name}
                purpose={card.purpose}
                ownerName={card.ownerName || t('dataCatalog.unknownOwner')}
                teamName={card.teamName}
                domainName={card.domainName}
                formattedUpdate={null}
                tagNames={card.tagNames}
                accessType={card.accessType}
                hasFullAccess={card.hasFullAccess}
                isPending={pendingIds.has(card.productId)}
                viewOnly={card.viewOnly}
                canRequestAccess={card.canRequestAccess}
                onRequestAccess={() =>
                  onRequestAccess({ id: card.productId, name: card.name })
                }
                variant={viewMode}
                matchLine={
                  hitMatch(hit) ? <HitMatchLine hit={hit} /> : undefined
                }
              />
            ))}
          </div>
        )}

        {/* ── Pagination ── */}
        {/* Hits come in the endpoint's relevance order; it has no sort. */}
        <Pagination
          currentPage={state.page}
          totalItems={total}
          pageSize={pageSize}
          pageSizeOptions={pageSizeOptions}
          onPageSizeChange={(size) => {
            onPageSizeChange(size);
            onChange({ page: 1 });
          }}
          onPageChange={(page) => onChange({ page })}
          isLoading={isFetching}
        />
      </section>
    </div>
  );
}
