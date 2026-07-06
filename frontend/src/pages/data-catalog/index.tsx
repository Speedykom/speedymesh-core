import { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, Globe, Lock, Clock, ChevronLeft, ChevronRight, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  useListDataProductsQuery,
  useGetDataProductsPermissionsQuery,
  useRequestAccessMutation,
  useListDomainsQuery,
} from '@/modules/data-product/data-product';
import { useGetMyAccessRequestsQuery } from '@/modules/access-request/access-request';
import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';
import { DataProduct, DataProductScope } from '@/modules/data-product/interface';
import { Slide, toast } from 'react-toastify';
import { Select, SelectItem } from '@tremor/react';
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

const PAGE_SIZE = 12;

export default function DataCatalogPage() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [accessTypeFilter, setAccessTypeFilter] = useState('');
  const [page, setPage] = useState(1);

  const [requestModalProduct, setRequestModalProduct] = useState<DataProduct | null>(null);
  const [consumerChoice, setConsumerChoice] = useState<'SINGLE_USER' | 'TEAM'>('SINGLE_USER');
  const [selectedTeam, setSelectedTeam] = useState('');
  const [selectedPurpose, setSelectedPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: productsData } = useListDataProductsQuery({ page, filter: 'All', tab: '1', search });
  const { data: permissionsData } = useGetDataProductsPermissionsQuery();
  const { data: myAccessRequests } = useGetMyAccessRequestsQuery();
  const { data: domains } = useListDomainsQuery();
  const { data: teamsData } = useGetCurrentUserTeamsQuery();
  const [requestAccess] = useRequestAccessMutation();

  const products: DataProduct[] = (productsData as any)?.resources ?? [];
  const totalPages: number = (productsData as any)?.total_pages ?? 1;

  const pendingIds = useMemo(
    () => new Set((myAccessRequests?.requests ?? []).filter((r) => r.status === 'PENDING').map((r) => r.dataproduct_id)),
    [myAccessRequests]
  );

  const hasPermission = useCallback(
    (productId: string, scope: DataProductScope) =>
      permissionsData?.find((dp) => dp.id === productId)?.scopes?.includes(scope),
    [permissionsData]
  );

  const filtered = useMemo(() => {
    let list = products;
    if (domainFilter) list = list.filter((p) => p.domain === domainFilter);
    if (accessTypeFilter) list = list.filter((p) => p.access_type === accessTypeFilter);
    return list;
  }, [products, domainFilter, accessTypeFilter]);

  const getOwnerName = (p: DataProduct) =>
    p.team?.members?.find((m: any) => m.role === 'owner')?.name || 'Unknown';

  const openRequestModal = (product: DataProduct) => {
    setRequestModalProduct(product);
    setConsumerChoice('SINGLE_USER');
    setSelectedTeam('');
    setSelectedPurpose('');
  };

  const closeRequestModal = () => setRequestModalProduct(null);

  const handleSubmitRequest = async () => {
    if (!requestModalProduct || !selectedPurpose) {
      toast.error(t('dataCatalog.requestAccessModal.errorMessage'), { position: 'bottom-right', autoClose: 2000, theme: 'colored', transition: Slide });
      return;
    }
    if (consumerChoice === 'TEAM' && !selectedTeam) {
      toast.error(t('dataCatalog.requestAccessModal.errorMessage'), { position: 'bottom-right', autoClose: 2000, theme: 'colored', transition: Slide });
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
      toast.success(t('dataCatalog.requestAccessModal.successMessage'), { position: 'bottom-right', autoClose: 2000, theme: 'colored', transition: Slide });
      closeRequestModal();
    } catch {
      toast.error(t('dataCatalog.requestAccessModal.errorMessage'), { position: 'bottom-right', autoClose: 2000, theme: 'colored', transition: Slide });
    } finally {
      setSubmitting(false);
    }
  };

  const purposes = i18n.language === 'fr' ? PURPOSES_FR : PURPOSES_EN;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">{t('dataCatalog.title')}</h1>
          <p className="mt-1 text-gray-500">{t('dataCatalog.description')}</p>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder={t('dataCatalog.searchPlaceholder')}
              className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
            />
          </div>
          <div className="w-full sm:w-48">
            <Select
              placeholder={t('dataCatalog.allDomains')}
              value={domainFilter}
              onValueChange={(v) => { setDomainFilter(v === '__all__' ? '' : v); setPage(1); }}
            >
              <SelectItem value="__all__">{t('dataCatalog.allDomains')}</SelectItem>
              {(domains ?? []).map((d) => (
                <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>
              ))}
            </Select>
          </div>
          <div className="w-full sm:w-48">
            <Select
              placeholder={t('dataCatalog.allAccessTypes')}
              value={accessTypeFilter}
              onValueChange={(v) => { setAccessTypeFilter(v === '__all__' ? '' : v); setPage(1); }}
            >
              <SelectItem value="__all__">{t('dataCatalog.allAccessTypes')}</SelectItem>
              <SelectItem value="public">{t('dataCatalog.public')}</SelectItem>
              <SelectItem value="teamonly">{t('dataCatalog.teamOnly')}</SelectItem>
              <SelectItem value="private">{t('dataCatalog.private')}</SelectItem>
            </Select>
          </div>
        </div>

        {/* Results count */}
        {filtered.length > 0 && (
          <p className="text-sm text-gray-500 mb-4">
            {t('dataCatalog.showingAll', { count: filtered.length })}
          </p>
        )}

        {/* Grid */}
        {filtered.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-gray-400 text-lg font-medium">{t('dataCatalog.noResults')}</p>
            <p className="text-gray-400 text-sm mt-1">{t('dataCatalog.noResultsDesc')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((product) => {
              const canView = hasPermission(product.id, DataProductScope.view);
              const isPending = pendingIds.has(product.id);
              const ownerName = getOwnerName(product);

              return (
                <div
                  key={product.id}
                  className="bg-white border border-gray-200 rounded-xl p-5 flex flex-col gap-3 hover:shadow-md transition-shadow"
                >
                  {/* Title + access type badge */}
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-gray-900 leading-tight line-clamp-2">
                      {product.name}
                    </h3>
                    <span className={`shrink-0 text-xs px-2 py-0.5 rounded-full font-medium ${
                      product.access_type === 'public'
                        ? 'bg-green-100 text-green-700'
                        : product.access_type === 'teamonly'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-gray-100 text-gray-600'
                    }`}>
                      {product.access_type === 'public'
                        ? t('dataCatalog.public')
                        : product.access_type === 'teamonly'
                        ? t('dataCatalog.teamOnly')
                        : t('dataCatalog.private')}
                    </span>
                  </div>

                  {/* Meta */}
                  <div className="text-sm text-gray-500 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-gray-700">{t('dataCatalog.owner')}:</span>
                      {ownerName}
                    </div>
                    {product.domain && (
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-gray-700">{t('dataCatalog.domain')}:</span>
                        {product.domain}
                      </div>
                    )}
                    {product.scheduleInterval && (
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {product.scheduleInterval}
                      </div>
                    )}
                  </div>

                  {/* Status + action */}
                  <div className="mt-auto pt-3 border-t border-gray-100 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                      {canView ? (
                        <><Globe className="w-3.5 h-3.5 text-green-500" /><span className="text-green-600">{t('dataCatalog.available')}</span></>
                      ) : isPending ? (
                        <><Clock className="w-3.5 h-3.5 text-amber-500" /><span className="text-amber-600">{t('dataCatalog.pending')}</span></>
                      ) : (
                        <><Lock className="w-3.5 h-3.5 text-gray-400" /><span className="text-gray-500">{t('dataCatalog.locked')}</span></>
                      )}
                    </div>

                    {canView ? (
                      <Link
                        href={`/data-products/${product.id}`}
                        className="text-xs px-3 py-1.5 rounded-lg bg-primary text-white hover:bg-primary/90 transition-colors"
                      >
                        {t('dataCatalog.viewProduct')}
                      </Link>
                    ) : isPending ? (
                      <span className="text-xs px-3 py-1.5 rounded-lg bg-amber-50 text-amber-600 border border-amber-200 cursor-default">
                        {t('dataCatalog.requestPending')}
                      </span>
                    ) : (
                      <button
                        onClick={() => openRequestModal(product)}
                        className="text-xs px-3 py-1.5 rounded-lg border border-primary text-primary hover:bg-primary/5 transition-colors"
                      >
                        {t('dataCatalog.requestAccess')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 mt-8">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="p-2 rounded-lg border border-gray-200 disabled:opacity-40 hover:bg-gray-50"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-gray-600">
              {page} / {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="p-2 rounded-lg border border-gray-200 disabled:opacity-40 hover:bg-gray-50"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Request Access Modal */}
      <AnimatePresence>
        {requestModalProduct && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
            onClick={(e) => { if (e.target === e.currentTarget) closeRequestModal(); }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 space-y-5"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">{t('dataCatalog.requestAccessModal.title')}</h2>
                  <p className="text-sm text-gray-500 mt-0.5">
                    {t('dataCatalog.requestAccessModal.subtitle')}{' '}
                    <span className="font-semibold text-gray-700">{requestModalProduct.name}</span>
                  </p>
                </div>
                <button onClick={closeRequestModal} className="text-gray-400 hover:text-gray-600">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scope */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">{t('dataCatalog.requestAccessModal.scopeLabel')}</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setConsumerChoice('SINGLE_USER')}
                    className={`p-3 rounded-lg border-2 text-left transition-colors ${
                      consumerChoice === 'SINGLE_USER'
                        ? 'border-primary bg-primary/5'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <p className="text-sm font-semibold text-gray-800">{t('dataCatalog.requestAccessModal.scopePersonal')}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{t('dataCatalog.requestAccessModal.scopePersonalDesc')}</p>
                  </button>
                  <button
                    onClick={() => setConsumerChoice('TEAM')}
                    className={`p-3 rounded-lg border-2 text-left transition-colors ${
                      consumerChoice === 'TEAM'
                        ? 'border-primary bg-primary/5'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <p className="text-sm font-semibold text-gray-800">{t('dataCatalog.requestAccessModal.scopeTeam')}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{t('dataCatalog.requestAccessModal.scopeTeamDesc')}</p>
                  </button>
                </div>
              </div>

              {/* Team picker */}
              {consumerChoice === 'TEAM' && (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-gray-700">{t('dataCatalog.requestAccessModal.teamLabel')}</p>
                  <Select
                    placeholder={t('dataCatalog.requestAccessModal.teamPlaceholder')}
                    value={selectedTeam}
                    onValueChange={setSelectedTeam}
                  >
                    {(teamsData?.teams ?? []).map((team) => (
                      <SelectItem key={team.id} value={team.id}>{team.name}</SelectItem>
                    ))}
                  </Select>
                </div>
              )}

              {/* Purpose */}
              <div className="space-y-1">
                <p className="text-sm font-medium text-gray-700">{t('dataCatalog.requestAccessModal.purposeLabel')}</p>
                <Select
                  placeholder={t('dataCatalog.requestAccessModal.purposePlaceholder')}
                  value={selectedPurpose}
                  onValueChange={setSelectedPurpose}
                >
                  {purposes.map((p) => (
                    <SelectItem key={p} value={p}>{p}</SelectItem>
                  ))}
                </Select>
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={closeRequestModal}
                  className="px-4 py-2 text-sm rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  {t('dataCatalog.requestAccessModal.cancelButton')}
                </button>
                <button
                  onClick={handleSubmitRequest}
                  disabled={submitting}
                  className="px-4 py-2 text-sm rounded-lg bg-primary text-white hover:bg-primary/90 disabled:opacity-60 transition-colors"
                >
                  {submitting ? '...' : t('dataCatalog.requestAccessModal.submitButton')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
