import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Search, Lock, Clock, ChevronLeft, ChevronRight,
  X, SlidersHorizontal, Database, Eye, ChevronDown,
} from 'lucide-react';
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
import { DataProduct, DataProductScope } from '@/modules/data-product/interface';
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
        <span className={`flex-1 truncate ${selected ? 'text-[#111827]' : 'text-[#9ca3af]'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 text-[#9ca3af] shrink-0 absolute right-3 top-1/2 -translate-y-1/2 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="mt-1 border border-[#e5e7eb] rounded-[10px] bg-white shadow-sm overflow-hidden">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => { onChange(opt.value); setOpen(false); }}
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

  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [page, setPage] = useState(1);
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  const [requestModalProduct, setRequestModalProduct] = useState<DataProduct | null>(null);
  const [consumerChoice, setConsumerChoice] = useState<'SINGLE_USER' | 'TEAM'>('SINGLE_USER');
  const [selectedTeam, setSelectedTeam] = useState('');
  const [selectedPurpose, setSelectedPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: productsData } = useListDataProductsCatalogQuery({ page, search });
  const { data: permissionsData } = useGetDataProductsPermissionsQuery();
  const { data: myAccessRequests, refetch: refetchMyAccessRequests } = useGetMyAccessRequestsQuery();
  const { data: domains } = useListDomainsQuery();
  const { data: tagsData } = useGetTagsQuery();

  const domainMap = useMemo(() => Object.fromEntries((domains ?? []).map((d) => [d.id, d.name])), [domains]);
  const tagMap = useMemo(() => Object.fromEntries(((tagsData as any)?.tags ?? []).map((t: any) => [t.id, t.name])), [tagsData]);
  const { data: teamsData } = useGetCurrentUserTeamsQuery();
  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const isStandardUser = roleData?.user_data.role === 'standard_user';
  const [requestAccess] = useRequestAccessMutation();

  const products: DataProduct[] = (productsData as any)?.resources ?? [];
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
      ) pages.push(i);
      if (page < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };

  const btnBase =
    'w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

  const activeFiltersCount = domainFilter ? 1 : 0;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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
      permissionsData?.find((dp) => dp.id === productId)?.scopes?.includes(scope),
    [permissionsData]
  );

  const filtered = useMemo(() => {
    if (!domainFilter) return products;
    return products.filter((p) => p.domain === domainFilter);
  }, [products, domainFilter]);

  const getOwnerName = (p: DataProduct) =>
    p.team?.members?.find((m: any) => m.role === 'owner')?.name || 'Unknown';

  const openRequestModal = (product: DataProduct) => {
    setRequestModalProduct(product);
    setConsumerChoice('SINGLE_USER'); // standard users always stay on this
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
      const selectedTeamObj = teamsData?.teams?.find((t) => t.id === selectedTeam);
      await requestAccess({
        id: requestModalProduct.id,
        access_scope: consumerChoice,
        purpose: selectedPurpose,
        ...(consumerChoice === 'TEAM' && selectedTeam
          ? { selected_team: selectedTeam, selected_team_name: selectedTeamObj?.name || '' }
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

  return (
    <Layout>
      <TopBar route="" />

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
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder={t('dataCatalog.searchPlaceholder')}
              className="w-full h-[40px] pl-9 pr-4 rounded-[10px] border border-[#e5e7eb] text-[14px] text-[#111827] placeholder-[#9ca3af] bg-white outline-none focus:border-[#56a09a] focus:ring-1 focus:ring-[#56a09a] transition-colors"
            />
          </div>

          <div className="relative" ref={filterRef}>
            <button
              onClick={() => setFilterOpen((v) => !v)}
              className={`flex items-center gap-2 h-[40px] px-4 border rounded-[10px] text-[14px] transition-colors whitespace-nowrap ${
                activeFiltersCount > 0
                  ? 'bg-[#eff6f5] border-[#56a09a] text-[#56a09a]'
                  : 'bg-white border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb]'
              }`}
            >
              <SlidersHorizontal className="w-[16px] h-[16px]" />
              {t('dataCatalog.filtersTitle')}
              {activeFiltersCount > 0 && (
                <span className="ml-1 w-5 h-5 rounded-full bg-[#56a09a] text-white text-[11px] flex items-center justify-center">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {filterOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 bg-white border border-[#e5e7eb] rounded-[14px] shadow-xl z-[30] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-[#f3f4f6]">
                  <span className="text-[13px] font-semibold text-[#111827]">
                    {t('dataCatalog.filtersTitle')}
                  </span>
                  {activeFiltersCount > 0 && (
                    <button
                      onClick={() => { setDomainFilter(''); setPage(1); }}
                      className="flex items-center gap-1 text-[12px] text-[#56a09a] hover:text-[#4a908a]"
                    >
                      <X className="w-3 h-3" />
                      Clear
                    </button>
                  )}
                </div>

                <div className="p-4 flex flex-col gap-5">
                  {/* Domain */}
                  <div>
                    <p className="text-[11px] font-semibold text-[#9ca3af] uppercase tracking-wide mb-2">
                      {t('dataCatalog.domainLabel')}
                    </p>
                    <div className="flex flex-col gap-[2px]">
                      {[{ id: '', name: t('dataCatalog.allDomains') }, ...(domains ?? [])].map((d) => (
                        <button
                          key={d.id || '__all__'}
                          onClick={() => { setDomainFilter(d.id === '' ? '' : d.name); setPage(1); }}
                          className={`flex items-center w-full px-3 py-2 rounded-[8px] text-[13px] text-left transition-colors ${
                            (d.id === '' ? domainFilter === '' : domainFilter === d.name)
                              ? 'bg-[#eff6f5] text-[#56a09a]'
                              : 'text-[#374151] hover:bg-[#f9fafb]'
                          }`}
                        >
                          {d.name}
                        </button>
                      ))}
                    </div>
                  </div>

                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Results count ── */}
        {filtered.length > 0 && (
          <p className="text-[14px] text-[#6b7280]">
            {t('dataCatalog.showingAll', { count: filtered.length })}
          </p>
        )}

        {/* ── Grid / Empty state ── */}
        {filtered.length === 0 ? (
          <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[463px] flex items-center justify-center">
            <div className="flex flex-col items-center text-center max-w-[437px]">
              <div className="w-24 h-24 bg-[#eff6f5] rounded-[16px] flex items-center justify-center mb-8">
                <Database className="w-12 h-12 text-[#56a09a]" />
              </div>
              <h3
                className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4"
                style={{ letterSpacing: '-0.6px' }}
              >
                {t('dataCatalog.noResults')}
              </h3>
              <p className="text-[15px] text-[#6b7280] leading-6">
                {t('dataCatalog.noResultsDesc')}
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((product) => {
              const canView    = hasPermission(product.id, DataProductScope.view);
              const canConsume = hasPermission(product.id, DataProductScope.consume);
              const canOwn     = hasPermission(product.id, DataProductScope.own);
              const hasFullAccess = canConsume || canOwn;
              // Public products are always previewable even without an explicit Keycloak view grant
              const canPreview = canView || product.access_type === 'public';
              const viewOnly   = canPreview && !hasFullAccess;
              const isPending  = pendingIds.has(product.id);
              const ownerName  = getOwnerName(product);

              const accessTypeLabel =
                product.access_type === 'public'
                  ? t('dataCatalog.public')
                  : product.access_type === 'teamonly'
                  ? t('dataCatalog.teamOnly')
                  : t('dataCatalog.restricted');

              const purpose = product.description?.purpose;
              const formattedUpdate = product.last_update
                ? new Date(product.last_update).toLocaleDateString(i18n.language === 'fr' ? 'fr-FR' : 'en-GB', {
                    day: '2-digit', month: 'short', year: 'numeric',
                  })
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
                      {(product.access_type !== 'public' || viewOnly) && !hasFullAccess && (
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
                      <span className="text-[13px] text-[#9ca3af]">{t('dataCatalog.owner')}</span>
                      <span className="text-[13px] font-semibold text-[#111827] text-right truncate max-w-[60%]">{ownerName}</span>
                    </div>
                    {product.team?.name && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#9ca3af]">{t('dataCatalog.team')}</span>
                        <span className="text-[13px] font-semibold text-[#111827] text-right truncate max-w-[60%]">{product.team.name}</span>
                      </div>
                    )}
                    {product.domain && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#9ca3af]">{t('dataCatalog.domain')}</span>
                        <span className="text-[13px] font-semibold text-[#111827] text-right truncate max-w-[60%]">{domainMap[product.domain] ?? product.domain}</span>
                      </div>
                    )}
                    {formattedUpdate && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#9ca3af]">{t('dataCatalog.updated')}</span>
                        <span className="text-[13px] font-semibold text-[#111827]">{formattedUpdate}</span>
                      </div>
                    )}
                    {product.version && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#9ca3af]">{t('dataCatalog.version')}</span>
                        <span className="text-[13px] font-semibold text-[#111827]">{product.version}</span>
                      </div>
                    )}
                    {product.scheduleInterval && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#9ca3af]">{t('dataCatalog.schedule')}</span>
                        <span className="text-[13px] font-semibold text-[#111827]">{product.scheduleInterval}</span>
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
                  <span key={`e-${i}`} className="w-9 h-9 flex items-center justify-center text-[13px] text-[#6b7280]">…</span>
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
            onClick={(e) => { if (e.target === e.currentTarget) closeRequestModal(); }}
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
                <button onClick={closeRequestModal} className="text-[#9ca3af] hover:text-[#374151]">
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
                    <button
                      onClick={() => setConsumerChoice('SINGLE_USER')}
                      className={`p-3 rounded-[10px] border-2 text-left transition-colors ${
                        consumerChoice === 'SINGLE_USER'
                          ? 'border-[#56a09a] bg-[#eff6f5]'
                          : 'border-[#e5e7eb] hover:border-[#d1d5db]'
                      }`}
                    >
                      <p className="text-[14px] font-semibold text-[#111827]">
                        {t('dataCatalog.requestAccessModal.scopePersonal')}
                      </p>
                      <p className="text-[12px] text-[#6b7280] mt-0.5">
                        {t('dataCatalog.requestAccessModal.scopePersonalDesc')}
                      </p>
                    </button>
                    <button
                      onClick={() => setConsumerChoice('TEAM')}
                      className={`p-3 rounded-[10px] border-2 text-left transition-colors ${
                        consumerChoice === 'TEAM'
                          ? 'border-[#56a09a] bg-[#eff6f5]'
                          : 'border-[#e5e7eb] hover:border-[#d1d5db]'
                      }`}
                    >
                      <p className="text-[14px] font-semibold text-[#111827]">
                        {t('dataCatalog.requestAccessModal.scopeTeam')}
                      </p>
                      <p className="text-[12px] text-[#6b7280] mt-0.5">
                        {t('dataCatalog.requestAccessModal.scopeTeamDesc')}
                      </p>
                    </button>
                  </div>
                </div>
              )}

              {/* Team picker */}
              {!isStandardUser && consumerChoice === 'TEAM' && (
                <div className="space-y-1">
                  <p className="text-[14px] font-medium text-[#374151]">
                    {t('dataCatalog.requestAccessModal.teamLabel')}
                  </p>
                  <InlineSelect
                    value={selectedTeam}
                    onChange={setSelectedTeam}
                    placeholder={t('dataCatalog.requestAccessModal.teamPlaceholder')}
                    options={(teamsData?.teams ?? []).map((team) => ({ label: team.name, value: team.id }))}
                  />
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
                  placeholder={t('dataCatalog.requestAccessModal.purposePlaceholder')}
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
                  {submitting ? '...' : t('dataCatalog.requestAccessModal.submitButton')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Layout>
  );
}
