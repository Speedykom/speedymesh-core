import { useId, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { SearchX } from 'lucide-react';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import PageHeading from '@/common/components/ui/PageHeading';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { InlineLoader } from '@/common/components/ui/PageLoader';
import { Loading } from '@/common/components/ui/Loading';
import Pagination from '@/common/components/ui/Pagination';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { usePermission } from '@/common/hooks/use-permission';
import { useMeQuery } from '@modules/auth/auth';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';
import type { SearchHit } from '@/modules/search/interface';
import { useSearchQuery } from '@/modules/search/search';
import {
  groupSearchHits,
  searchHitActions,
} from '@/modules/search/utils/grouping';
import {
  readSearchUrl,
  writeSearchUrl,
  type SearchUrlState,
} from '@/modules/search/utils/url';
import { MIN_QUERY_LENGTH } from '@/modules/search/components/SearchPalette';
import SearchFacets from '@/modules/search/components/SearchFacets';
import SearchResultGroups from '@/modules/search/components/SearchResultGroups';

const PAGE_SIZE = 20;

/** The full results page behind the palette's "see all": /search?q=... */
export default function SearchPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const idPrefix = useId();
  const { hasPermission } = usePermission();
  const { isLoading: userLoading } = useMeQuery('');
  const [requestHit, setRequestHit] = useState<SearchHit | null>(null);

  const state = useMemo(() => readSearchUrl(router.query), [router.query]);
  const ready = router.isReady && state.q.length >= MIN_QUERY_LENGTH;
  // Hits come from currentData, the answer to this very query; data would
  // keep the previous page's hits clickable while the next one loads. The
  // facets stay on data so the sidebar does not vanish on every filter, but
  // they are disabled until currentData answers the filters they show.
  const { data, currentData, isFetching, isError } = useSearchQuery(
    { ...state, pageSize: PAGE_SIZE },
    { skip: !ready }
  );
  const groups = useMemo(
    () => (ready && currentData ? groupSearchHits(currentData.results) : []),
    [currentData, ready]
  );

  const update = (next: Partial<SearchUrlState>) => {
    const merged = { ...state, ...next };
    const query = writeSearchUrl(merged);
    if (JSON.stringify(query) === JSON.stringify(writeSearchUrl(state))) return;
    router.replace({ pathname: '/search', query }, undefined, {
      shallow: true,
    });
  };

  const activate = (hit: SearchHit) => {
    const actions = searchHitActions(hit);
    if (actions.open) router.push(actions.open);
    else if (actions.requestAccess) setRequestHit(hit);
  };

  if (userLoading) return <Loading />;

  if (!hasPermission('data-product:read')) {
    return (
      <Layout>
        <TopBar />
        <Unauthorized />
      </Layout>
    );
  }

  const total = ready && currentData ? currentData.total : 0;

  return (
    <Layout>
      <TopBar />
      <div className="flex flex-col gap-6">
        <PageHeading
          title={t('search.title')}
          subtitle={
            state.q ? t('search.resultsFor', { query: state.q }) : undefined
          }
          className="mb-0"
        />
        <SearchInput
          value={state.q}
          // The input reports its value once on mount too; only a changed
          // query goes back to page one, so a reload keeps ?page=.
          onChange={(q) => update(q === state.q ? {} : { q, page: 1 })}
          placeholder={t('topbar.searchPlaceholder')}
          isLoading={isFetching}
          autoFocus={!state.q}
        />
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          {ready && data && (
            <aside className="w-full lg:w-64 lg:flex-shrink-0">
              <SearchFacets
                facets={data.facets}
                filters={state}
                onChange={(filters) => update({ ...filters, page: 1 })}
                disabled={!currentData}
              />
            </aside>
          )}
          <section className="flex min-w-0 flex-1 flex-col gap-4">
            {!ready ? (
              <p className="py-10 text-center text-sm text-gray-500">
                {t('search.minChars', { count: MIN_QUERY_LENGTH })}
              </p>
            ) : isError ? (
              <p className="py-10 text-center text-sm text-danger">
                {t('search.error')}
              </p>
            ) : !currentData ? (
              <div className="flex justify-center py-10">
                <InlineLoader label={t('search.searching')} />
              </div>
            ) : groups.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title={t('search.noResults', { query: state.q })}
                description={t('search.noResultsDesc')}
              />
            ) : (
              <>
                <p className="text-sm text-gray-500">
                  {currentData.truncated
                    ? // A truncated total is the bound plus one (501), so
                      // "more than" names the bound itself.
                      t('search.countTruncated', { count: total - 1 })
                    : t('search.count', { count: total })}
                  {currentData.truncated && (
                    <span className="block text-xs text-gray-400">
                      {t('search.truncated')}
                    </span>
                  )}
                </p>
                <div className="rounded-[16px] border border-tremor-border bg-white p-2">
                  <SearchResultGroups
                    groups={groups}
                    idPrefix={idPrefix}
                    ariaLabel={t('search.results')}
                    activeKey={null}
                    onActivate={activate}
                    focusable
                  />
                </div>
                <Pagination
                  currentPage={state.page}
                  pageSize={PAGE_SIZE}
                  totalItems={total}
                  onPageChange={(page) => update({ page })}
                  isLoading={isFetching}
                />
              </>
            )}
          </section>
        </div>
      </div>
      {requestHit && (
        <RequestAccessModal
          product={requestHit}
          onClose={() => setRequestHit(null)}
        />
      )}
    </Layout>
  );
}
