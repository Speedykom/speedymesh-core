import { useState, useMemo, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Search,
  Lock,
  Clock,
  ChevronLeft,
  ChevronRight,
  X,
  Database,
  Eye,
  ChevronDown,
  Users,
  User,
} from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { usePermission } from '@/common/hooks/use-permission';
import Link from 'next/link';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import {
  useListDataProductsCatalogQuery,
  useGetDataProductsPermissionsQuery,
  useRequestAccessMutation,
  useListDomainsQuery,
  useGetTagsQuery,
} from '@/modules/data-product/data-product';
import { useGetMyAccessRequestsQuery } from '@/modules/access-request/access-request';
import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useMeQuery } from '@modules/auth/auth';
import {
  DataProduct,
  DataProductPermission,
  DataProductScope,
  Domain,
} from '@/modules/data-product/interface';
import { Slide, toast } from 'react-toastify';
import { motion, AnimatePresence } from 'framer-motion';

const PURPOSES_EN = [
  'Research',
  'Data Integration (combine this data with other data products)',
  'Model Training',
  'Reporting',
  'Quality Assurance',
  'Market Research',
  'Educational Use',
  'Innovation Projects',
];

const PURPOSES_FR = [
  'Recherche',
  "Intégration de données (combiner ces données avec d'autres produits de données)",
  'Formation de modèles',
  'Rapports',
  'Assurance qualité',
  'Études de marché',
  'Utilisation éducative',
  "Projets d'innovation",
];

function InlineSelect({
  value,
  onChange,
  placeholder,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: { label: string; value: string }[];
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-[40px] px-3 pr-9 rounded-[10px] border text-[14px] text-left bg-white outline-none transition-colors flex items-center relative ${
          open ? 'border-[#56a09a] ring-1 ring-[#56a09a]' : 'border-[#e5e7eb]'
        }`}
      >
        <span
          className={`flex-1 truncate ${selected ? 'text-[#111827]' : 'text-[#9ca3af]'}`}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#9ca3af] shrink-0 absolute right-3 top-1/2 -translate-y-1/2 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="mt-1 border border-[#e5e7eb] rounded-[10px] bg-white shadow-sm overflow-y-auto max-h-48">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              className={`w-full text-left px-3 py-2.5 text-[14px] transition-colors ${
                value === opt.value
                  ? 'bg-[#eff6f5] text-[#56a09a]'
                  : 'text-[#111827] hover:bg-[#f9fafb]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DataCatalogPage() {
  const { t, i18n } = useTranslation();
  const { hasPermission: hasPagePermission } = usePermission();
  const { data: userData, isLoading: userLoading } = useMeQuery('');
  const isMemberOfTeamOrOrg = userData?.team_org_membership;

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [tagsFilter, setTagsFilter] = useState<string[]>([]);
  const [page, setPage] = useState(1);

  const [requestModalProduct, setRequestModalProduct] =
    useState<DataProduct | null>(null);
  const [consumerChoice, setConsumerChoice] = useState<'SINGLE_USER' | 'TEAM'>(
    'SINGLE_USER'
  );
  const [selectedTeam, setSelectedTeam] = useState('');
  const [selectedPurpose, setSelectedPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const {
    data: productsData,
    isLoading,
    isFetching,
  } = useListDataProductsCatalogQuery({
    page,
    search: debouncedSearch,
    domain: domainFilter,
    tags: tagsFilter.join(','),
  });
  const { data: permissionsData } = useGetDataProductsPermissionsQuery();
  const { data: myAccessRequests, refetch: refetchMyAccessRequests } =
    useGetMyAccessRequestsQuery();
  const { data: domains } = useListDomainsQuery();
  const { data: tagsData } = useGetTagsQuery();

  const domainMap = useMemo(
    () =>
      Object.fromEntries((domains ?? []).map((d: Domain) => [d.id, d.name])),
    [domains]
  );
  const tagMap = useMemo(
    () =>
      Object.fromEntries(
        ((tagsData as any)?.tags ?? []).map((t: any) => [t.id, t.name])
      ),
    [tagsData]
  );
  const { data: teamsData } = useGetCurrentUserTeamsQuery();
  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const isStandardUser = roleData?.user_data.role === 'standard_user';
  const [requestAccess] = useRequestAccessMutation();

  const products: DataProduct[] = useMemo(
    () => (productsData as any)?.resources ?? [],
    [productsData]
  );
  const totalPages: number = (productsData as any)?.total_pages ?? 1;
  const totalCount: number = (productsData as any)?.total_count ?? 0;

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (page > 3) pages.push('...');
      for (
        let i = Math.max(2, page - 1);
        i <= Math.min(totalPages - 1, page + 1);
        i++
      )
        pages.push(i);
      if (page < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };

  const btnBase =
    'w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

  const activeFiltersCount = (domainFilter ? 1 : 0) + tagsFilter.length;

  const pendingIds = useMemo(
    () =>
      new Set(
        (myAccessRequests?.requests ?? [])
          .filter((r) => r.status === 'PENDING')
          .map((r) => r.resource.id)
      ),
    [myAccessRequests]
  );

  const hasPermission = useCallback(
    (productId: string, scope: DataProductScope) =>
      permissionsData
        ?.find((dp: DataProductPermission) => dp.id === productId)
        ?.scopes?.includes(scope),
    [permissionsData]
  );

  const getOwnerName = (p: DataProduct) =>
    p.team?.members?.find((m: any) => m.role === 'owner')?.name || 'Unknown';

  useEffect(() => {
    if (
      !isStandardUser &&
      consumerChoice === 'TEAM' &&
      teamsData?.teams?.length
    ) {
      setSelectedTeam(teamsData.teams[0].id);
    }
  }, [isStandardUser, consumerChoice, teamsData]);

  const openRequestModal = (product: DataProduct) => {
    setRequestModalProduct(product);
    setConsumerChoice(isStandardUser ? 'SINGLE_USER' : 'TEAM');
    setSelectedTeam('');
    setSelectedPurpose('');
  };

  const closeRequestModal = () => setRequestModalProduct(null);

  const handleSubmitRequest = async () => {
    if (!requestModalProduct || !selectedPurpose) {
      toast.error(t('dataCatalog.requestAccessModal.errorMessage'), {
        position: 'bottom-right',
        autoClose: 2000,
        theme: 'colored',
        transition: Slide,
      });
      return;
    }
    if (consumerChoice === 'TEAM' && !selectedTeam) {
      toast.error(t('dataCatalog.requestAccessModal.errorMessage'), {
        position: 'bottom-right',
        autoClose: 2000,
        theme: 'colored',
        transition: Slide,
      });
      return;
    }
    setSubmitting(true);
    try {
      const selectedTeamObj = teamsData?.teams?.find(
        (t) => t.id === selectedTeam
      );
      await requestAccess({
        id: requestModalProduct.id,
        access_scope: consumerChoice,
        purpose: selectedPurpose,
        ...(consumerChoice === 'TEAM' && selectedTeam
          ? {
              selected_team: selectedTeam,
              selected_team_name: selectedTeamObj?.name || '',
            }
          : {}),
      }).unwrap();
      toast.success(t('dataCatalog.requestAccessModal.successMessage'), {
        position: 'bottom-right',
        autoClose: 2000,
        theme: 'colored',
        transition: Slide,
      });
      refetchMyAccessRequests();
      closeRequestModal();
    } catch {
      toast.error(t('dataCatalog.requestAccessModal.errorMessage'), {
        position: 'bottom-right',
        autoClose: 2000,
        theme: 'colored',
        transition: Slide,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const purposes = i18n.language === 'fr' ? PURPOSES_FR : PURPOSES_EN;

  if (userLoading) return <PageLoader />;

  if (!hasPagePermission('data-product:read') || !isMemberOfTeamOrOrg) {
    return (
      <Layout>
        <TopBar />
        {!isMemberOfTeamOrOrg && (
          <p className="text-center text-red-500 mt-4 max-w-md mx-auto">
            Some elements may not be visible due to limited access. You are not
            assigned to any organization or team!
          </p>
        )}
        <Unauthorized />
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar />

      <div className="flex flex-col gap-6">
        {/* ── Header ── */}
        <div>
          <h1 className="text-[32px] font-normal leading-[48px] text-[#111827]">
            {t('dataCatalog.title')}
          </h1>
          <p className="text-[16px] text-[#6b7280] leading-6">
            {t('dataCatalog.description')}
          </p>
        </div>

        {/* ── Search & Filter ── */}
        <div className="flex items-center gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-[16px] h-[16px] text-[#9ca3af]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t('dataCatalog.searchPlaceholder')}
              className="w-full h-[40px] pl-9 pr-4 rounded-[10px] border border-[#e5e7eb] text-[14px] text-[#111827] placeholder-[#9ca3af] bg-white outline-none focus:border-[#56a09a] focus:ring-1 focus:ring-[#56a09a] transition-colors"
            />
          </div>

          <FilterPanel
            label={t('dataCatalog.filtersTitle')}
            clearLabel={t('common.clear', { defaultValue: 'Clear' })}
            activeCount={activeFiltersCount}
            onClear={() => {
              setDomainFilter('');
              setTagsFilter([]);
              setPage(1);
            }}
            sections={[
              {
                type: 'radio-list',
                label: t('dataCatalog.domainLabel'),
                value: domainFilter,
                onChange: (v) => {
                  setDomainFilter(v);
                  setPage(1);
                },
                options: [
                  { value: '', label: t('dataCatalog.allDomains') },
                  ...(domains ?? []).map((d: Domain) => ({
                    value: d.id,
                    label: d.name,
                  })),
                ],
              },
              ...((tagsData as any)?.tags?.length
                ? [
                    {
                      type: 'chip-group-multi' as const,
                      label: t('dataCatalog.tagsLabel', {
                        defaultValue: 'Tags',
                      }),
                      value: tagsFilter,
                      onChange: (v: string[]) => {
                        setTagsFilter(v);
                        setPage(1);
                      },
                      options: ((tagsData as any)?.tags ?? []).map(
                        (tag: any) => ({
                          value: tag.id,
                          label: tag.name,
                        })
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </div>

        {/* ── Results count ── */}
        {!isLoading && !isFetching && totalCount > 0 && (
          <p className="text-[14px] text-[#6b7280]">
            {t('dataCatalog.showingAll', { count: totalCount })}
          </p>
        )}

        {/* ── Grid / Empty state ── */}
        {isLoading || isFetching ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="bg-white border border-[#e5e7eb] rounded-[12px] p-5 flex flex-col gap-4 animate-pulse"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="h-4 bg-[#f3f4f6] rounded w-3/4 mb-2" />
                    <div className="h-3 bg-[#f3f4f6] rounded w-full" />
                  </div>
                </div>
                <div className="border-t border-[#f3f4f6] pt-4 flex flex-col gap-3">
                  {[0, 1, 2].map((j) => (
                    <div key={j} className="flex items-center justify-between">
                      <div className="h-3 bg-[#f3f4f6] rounded w-1/4" />
                      <div className="h-3 bg-[#f3f4f6] rounded w-1/3" />
                    </div>
                  ))}
                </div>
                <div className="border-t border-[#f3f4f6] pt-4 mt-auto">
                  <div className="h-[42px] bg-[#f3f4f6] rounded-[8px]" />
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <EmptyState
            icon={Database}
            title={
              search
                ? t('dataCatalog.noSearchResults', { query: search })
                : t('dataCatalog.noResults')
            }
            description={
              search
                ? t('dataCatalog.tryDifferentSearch')
                : t('dataCatalog.noResultsDesc')
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {products.map((product) => {
              const canView = hasPermission(product.id, DataProductScope.view);
              const canConsume = hasPermission(
                product.id,
                DataProductScope.consume
              );
              const canOwn = hasPermission(product.id, DataProductScope.own);
              const hasFullAccess = canConsume || canOwn;
              // Public products are always previewable even without an explicit Keycloak view grant
              const canPreview = canView || product.access_type === 'public';
              const viewOnly = canPreview && !hasFullAccess;
              const isPending = pendingIds.has(product.id);
              const ownerName = getOwnerName(product);

              const purpose = product.description?.purpose;
              const formattedUpdate = product.last_update
                ? new Date(product.last_update).toLocaleDateString(
                    i18n.language === 'fr' ? 'fr-FR' : 'en-GB',
                    {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    }
                  )
                : null;

              return (
                <div
                  key={product.id}
                  className="bg-white border border-[#e5e7eb] rounded-[12px] p-5 flex flex-col gap-4 hover:shadow-md transition-shadow"
                >
                  {/* Title + badges */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-[16px] font-bold text-[#111827] leading-snug">
                        {product.name}
                      </h3>
                      {purpose && (
                        <p className="mt-1 text-[12px] text-[#6b7280] leading-[1.5] line-clamp-2">
                          {purpose}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {(product.access_type !== 'public' || viewOnly) &&
                        !hasFullAccess && (
                          <span className="flex items-center gap-1 text-[12px] px-2.5 py-1 rounded-full font-medium bg-[#fffbeb] text-[#bb4d00]">
                            <Lock className="w-3 h-3" />
                            {t('dataCatalog.locked')}
                          </span>
                        )}
                      {product.enable_preview && (
                        <span className="flex items-center gap-1 text-[12px] px-2.5 py-1 rounded-full font-medium bg-[#eff6f5] text-[#56a09a] border border-[#ccede9]">
                          <Eye className="w-3 h-3" />
                          {t('dataCatalog.preview')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Meta rows — label left (gray), value right (bold dark) */}
                  <div className="border-t border-[#f3f4f6] pt-4 flex flex-col gap-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] text-[#9ca3af]">
                        {t('dataCatalog.owner')}
                      </span>
                      <span className="text-[13px] font-semibold text-[#111827] text-right truncate max-w-[60%]">
                        {ownerName}
                      </span>
                    </div>
                    {product.team?.name && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#9ca3af]">
                          {t('dataCatalog.team')}
                        </span>
                        <span className="text-[13px] font-semibold text-[#111827] text-right truncate max-w-[60%]">
                          {product.team.name}
                        </span>
                      </div>
                    )}
                    {product.domain && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#9ca3af]">
                          {t('dataCatalog.domain')}
                        </span>
                        <span className="text-[13px] font-semibold text-[#111827] text-right truncate max-w-[60%]">
                          {domainMap[product.domain] ?? product.domain}
                        </span>
                      </div>
                    )}
                    {formattedUpdate && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#9ca3af]">
                          {t('dataCatalog.updated')}
                        </span>
                        <span className="text-[13px] font-semibold text-[#111827]">
                          {formattedUpdate}
                        </span>
                      </div>
                    )}
                    {product.version && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#9ca3af]">
                          {t('dataCatalog.version')}
                        </span>
                        <span className="text-[13px] font-semibold text-[#111827]">
                          {product.version}
                        </span>
                      </div>
                    )}
                    {product.scheduleInterval && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#9ca3af]">
                          {t('dataCatalog.schedule')}
                        </span>
                        <span className="text-[13px] font-semibold text-[#111827]">
                          {product.scheduleInterval}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Tags */}
                  {product.tags?.length > 0 && (
                    <div className="border-t border-[#f3f4f6] pt-4 flex flex-wrap gap-1.5">
                      {product.tags.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="px-2.5 py-0.5 rounded-full text-[12px] bg-[#eff6f5] text-[#56a09a] font-medium"
                        >
                          {tagMap[tag] ?? tag}
                        </span>
                      ))}
                      {product.tags.length > 2 && (
                        <span className="px-2.5 py-0.5 rounded-full text-[12px] bg-[#f3f4f6] text-[#6b7280] font-medium">
                          +{product.tags.length - 2} more
                        </span>
                      )}
                    </div>
                  )}

                  {/* Action */}
                  <div className="border-t border-[#f3f4f6] pt-4 mt-auto">
                    {hasFullAccess ? (
                      <Link
                        href={`/data-products/${product.id}?from=catalog`}
                        className="w-full flex items-center justify-center gap-2 h-[42px] rounded-[8px] bg-[#56a09a] text-white text-[14px] font-medium hover:bg-[#4a908a] transition-colors"
                      >
                        <Eye className="w-4 h-4" />
                        {t('dataCatalog.viewProduct')}
                      </Link>
                    ) : isPending ? (
                      <button
                        disabled
                        className="w-full flex items-center justify-center gap-1.5 h-[42px] rounded-[8px] bg-orange-50 text-orange-600 border border-orange-200 cursor-default text-[14px] font-medium"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {t('dataCatalog.requestPending')}
                      </button>
                    ) : viewOnly ? (
                      <div className="flex gap-2">
                        <Link
                          href={`/data-products/${product.id}?from=catalog`}
                          className="flex items-center justify-center w-[42px] h-[42px] rounded-[8px] border border-[#e5e7eb] text-[#6b7280] hover:bg-[#f9fafb] hover:text-[#374151] transition-colors shrink-0"
                          title={t('dataCatalog.viewPreview')}
                        >
                          <Eye className="w-4 h-4" />
                        </Link>
                        <button
                          onClick={() => openRequestModal(product)}
                          className="flex-1 flex items-center justify-center gap-2 h-[42px] rounded-[8px] border border-[#56a09a] text-[#56a09a] bg-transparent text-[14px] font-medium hover:bg-[#eff6f5] transition-colors"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          {t('dataCatalog.requestAccess')}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => openRequestModal(product)}
                        className="w-full flex items-center justify-center gap-2 h-[42px] rounded-[8px] border border-[#56a09a] text-[#56a09a] bg-transparent text-[14px] font-medium hover:bg-[#eff6f5] transition-colors"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        {t('dataCatalog.requestAccess')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Pagination ── */}
        {totalCount > 6 && (
          <div className="flex items-center justify-between mt-6">
            <p className="text-[13px] text-[#6b7280]">
              {t('pagination.showing')}{' '}
              <span className="font-medium text-[#1f2937]">
                {(page - 1) * 6 + 1}–{Math.min(page * 6, totalCount)}
              </span>{' '}
              {t('pagination.of')}{' '}
              <span className="font-medium text-[#1f2937]">{totalCount}</span>{' '}
              {t('pagination.results')}
            </p>
            <div className="flex items-center gap-1">
              <button
                className={`${btnBase} border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-[#56a09a] hover:text-[#56a09a]`}
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {getPageNumbers().map((p, i) =>
                p === '...' ? (
                  <span
                    key={`e-${i}`}
                    className="w-9 h-9 flex items-center justify-center text-[13px] text-[#6b7280]"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    onClick={() => setPage(p as number)}
                    className={`${btnBase} ${
                      p === page
                        ? 'bg-[#56a09a] text-white border border-[#56a09a]'
                        : 'bg-white border border-[#e5e7eb] text-[#1f2937] hover:border-[#56a09a] hover:text-[#56a09a]'
                    }`}
                  >
                    {p}
                  </button>
                )
              )}
              <button
                className={`${btnBase} border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-[#56a09a] hover:text-[#56a09a]`}
                disabled={page === totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Request Access Modal ── */}
      <AnimatePresence>
        {requestModalProduct && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[600] flex items-center justify-center bg-black/50 px-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeRequestModal();
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-[14px] shadow-xl w-full max-w-lg p-6 space-y-5"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-bold text-[#111827]">
                    {t('dataCatalog.requestAccessModal.title')}
                  </h2>
                  <p className="text-[14px] text-[#6b7280] mt-0.5">
                    {t('dataCatalog.requestAccessModal.subtitle')}{' '}
                    <span className="font-semibold text-[#374151]">
                      {requestModalProduct.name}
                    </span>
                  </p>
                </div>
                <button
                  onClick={closeRequestModal}
                  className="text-[#9ca3af] hover:text-[#374151]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scope — hidden for standard users (always personal) */}
              {!isStandardUser && (
                <div className="space-y-2">
                  <p className="text-[14px] font-medium text-[#374151]">
                    {t('dataCatalog.requestAccessModal.scopeLabel')}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        {
                          value: 'TEAM' as const,
                          Icon: Users,
                          label: t('dataCatalog.requestAccessModal.scopeTeam'),
                          sub: t(
                            'dataCatalog.requestAccessModal.scopeTeamDesc'
                          ),
                        },
                        {
                          value: 'SINGLE_USER' as const,
                          Icon: User,
                          label: t(
                            'dataCatalog.requestAccessModal.scopePersonal'
                          ),
                          sub: t(
                            'dataCatalog.requestAccessModal.scopePersonalDesc'
                          ),
                        },
                      ] as const
                    ).map(({ value, Icon, label, sub }) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setConsumerChoice(value)}
                        className={`flex items-start gap-3 p-4 rounded-[10px] border-2 text-left transition-all duration-150 ${
                          consumerChoice === value
                            ? 'border-[#56A09A] bg-[#56A09A]/5'
                            : 'border-[#EBE6E8] bg-white hover:border-[#56A09A]/40 hover:bg-[#FAFAFA]'
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex-shrink-0 w-8 h-8 rounded-[8px] flex items-center justify-center ${
                            consumerChoice === value
                              ? 'bg-[#56A09A]/15 text-[#56A09A]'
                              : 'bg-[#F3F4F6] text-[#717171]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <p
                            className={`text-[13px] font-semibold leading-5 ${
                              consumerChoice === value
                                ? 'text-[#56A09A]'
                                : 'text-[#0B0B0B]'
                            }`}
                          >
                            {label}
                          </p>
                          <p className="text-[11px] text-[#717171] leading-4 mt-0.5">
                            {sub}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Purpose */}
              <div className="space-y-1">
                <p className="text-[14px] font-medium text-[#374151]">
                  {t('dataCatalog.requestAccessModal.purposeLabel')}
                </p>
                <InlineSelect
                  value={selectedPurpose}
                  onChange={setSelectedPurpose}
                  placeholder={t(
                    'dataCatalog.requestAccessModal.purposePlaceholder'
                  )}
                  options={purposes.map((p) => ({ label: p, value: p }))}
                />
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={closeRequestModal}
                  className="h-[40px] px-5 text-[14px] rounded-[10px] border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb] transition-colors"
                >
                  {t('dataCatalog.requestAccessModal.cancelButton')}
                </button>
                <button
                  onClick={handleSubmitRequest}
                  disabled={submitting}
                  className="h-[40px] px-5 text-[14px] rounded-[10px] bg-[#56a09a] text-white hover:bg-[#4a908a] disabled:opacity-60 transition-colors"
                >
                  {submitting
                    ? '...'
                    : t('dataCatalog.requestAccessModal.submitButton')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Layout>
  );
}
