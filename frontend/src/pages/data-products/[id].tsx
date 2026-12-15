import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronsUpDown,
  Clock,
  Database,
  Download,
  Edit3,
  Eye,
  KeyRound,
  Loader2,
  Lock,
  Package,
  Share2,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import Layout from '@/common/components/layout/Layout';
import { BackButton } from '@/common/components/ui/BackButton';
import Tabs, { type TabItem } from '@/common/components/ui/Tabs';
import { isModuleEnabled } from '@/common/utils/modules';
import { NO_SCHEDULE_LABEL } from '@/common/utils/schedule';
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { useRouter } from 'next/router';
import GeneralDataProducts from '@/modules/data-product/components/DataProductsView/GeneralDataProductsTab';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';
import GovernanceDataProductsTab from '@/modules/data-product/components/DataProductsView/GovernanceDataProductsTab';
import InputPorts from '@/modules/data-product/components/DataProductsView/InputPorts';
import OutputPorts from '@/modules/data-product/components/DataProductsView/OutputPorts';
import AuditTrail from '@/modules/data-product/components/DataProductsView/AuditTrail';
import ExecutionHistory from '@/modules/data-product/components/DataProductsView/ExecutionHistory';
import QualityTab from '@/modules/data-product/components/DataProductsView/ValidationTab';
import Charts from '@/modules/process/components/StepperElements/Charts';
import DataProductLineage from '@/modules/data-product/components/DataProductsView/DataProductLineage';
import GisStudioTab from '@/modules/data-product/components/DataProductsView/GisStudioTab';
import {
  useGetDataProductPermissionsByIdQuery,
  useGetDataProductQuery,
  useGetDataProductHasDataQuery,
  useGetDataProductPreviewQuery,
  useLazyDownloadDataProductPreviewQuery,
  useGetDataProductUsersQuery,
} from '@/modules/data-product/data-product';
import { useGetProcessQuery } from '@/modules/process/process';
import { useDagSchedule } from '@/modules/process/hooks/useDagSchedule';
import { useGetUserRolesQuery } from '@modules/user/user';
import type { DagDetails } from '@/modules/process/interface';
import { Delete } from '@/modules/data-product/views/delete';
import { reportGlobalError } from '@/common/utils/globalNotificationStore';
import { motion, AnimatePresence } from 'framer-motion';
import TopBar from '@/common/components/layout/TopBar';
import PageHeading from '@/common/components/ui/PageHeading';
import { Loading } from '@/common/components/ui/Loading';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { StatCard } from '@/common/components/ui/StatCard';
import ShareDataProductModal from '@/modules/data-product/components/ShareDataProduct';
import EditDataProduct from '@/modules/data-product/views/edit';
import AccessTypeBadge from '@/modules/data-product/components/AccessTypeBadge';
import { ConformityBadge } from '@/modules/data-product/components/conformity/ConformityBadge';
import { ConformityChecklist } from '@/modules/data-product/components/conformity/ConformityChecklist';
import { DataProductScope, TeamMember } from '@/modules/data-product/interface';
import { useGetMyAccessRequestsQuery } from '@/modules/access-request/access-request';
import {
  useSetBreadcrumbMiddle,
  useSetLastBreadcrumb,
} from '@/common/hooks/use-breadcrumbs';
import {
  DATA_PRODUCT_ORIGINS,
  parseDataProductOrigin,
} from '@/modules/data-product/utils/origin';
import {
  availableDataProductTabs,
  type DataProductTabId as TabId,
} from '@/modules/data-product/utils/tabs';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { NotFound } from '@/common/components/ui/NotFound';
import { getPublicEnv } from '@/common/config/public-env';
import { DATA_PRODUCT_TAB_QUERY_VALUES } from '@/common/constants/notificationTargets';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { usePermission } from '@/common/hooks/use-permission';
import { ErrorState } from '@/common/components/ui/ErrorState';
import EntityTable, { type Column } from '@/common/components/ui/EntityTable';
import Pagination from '@/common/components/ui/Pagination';
import { SearchInput } from '@/common/components/ui/SearchInput';
import Button from '@/common/components/ui/Button';

const gisStudioFeatureEnabled =
  isModuleEnabled('gis-studio') &&
  Boolean(getPublicEnv('NEXT_PUBLIC_GIS_STUDIO_URL'));

const PREVIEW_PAGE_SIZE_OPTIONS = [5, 10, 20, 50];

// Each preview column keeps this width, so a data product with many columns
// scrolls sideways instead of squeezing them until the headers run together.
// Long names and values are cut with an ellipsis inside it (full text on hover).
const PREVIEW_COLUMN_WIDTH_CLASS = 'w-[180px]';

function isNumericDtype(dtype: string): boolean {
  return /^(int|uint|float)/i.test(dtype);
}

function dtypeBadgeClass(dtype: string): string {
  if (isNumericDtype(dtype)) return 'bg-blue-50 text-blue-600';
  if (/^datetime/i.test(dtype)) return 'bg-purple-50 text-purple-600';
  if (/^bool/i.test(dtype)) return 'bg-amber-50 text-amber-600';
  return 'bg-emerald-50 text-emerald-600';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Wraps every case-insensitive match of `query` in `value` with <mark>. */
function highlightMatch(value: string, query: string): React.ReactNode {
  const needle = query.trim();
  if (!needle) return value;
  const parts = value.split(new RegExp(`(${escapeRegExp(needle)})`, 'gi'));
  if (parts.length === 1) return value;
  return parts.map((part, i) =>
    part.toLowerCase() === needle.toLowerCase() ? (
      <mark key={i} className="bg-yellow-200 text-inherit rounded-sm px-0.5">
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

function DataProductPreviewTab({
  dataProductId,
  dataProductName,
  hideMeta,
}: {
  dataProductId: string;
  dataProductName?: string;
  hideMeta?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(PREVIEW_PAGE_SIZE_OPTIONS[0]);
  const [sortBy, setSortBy] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Deep-link support: read once when the router has the real query, then
  // keep the URL in sync with state so a shared link reopens the same view.
  const didInitFromUrl = useRef(false);
  useEffect(() => {
    if (!router.isReady || didInitFromUrl.current) return;
    didInitFromUrl.current = true;
    const q = router.query;
    if (typeof q.dpSearch === 'string') setSearchQuery(q.dpSearch);
    if (typeof q.dpPage === 'string') {
      const n = Number(q.dpPage);
      if (Number.isFinite(n) && n > 0) setCurrentPage(n);
    }
    if (typeof q.dpPageSize === 'string') {
      const n = Number(q.dpPageSize);
      if (PREVIEW_PAGE_SIZE_OPTIONS.includes(n)) setPageSize(n);
    }
    if (typeof q.dpSortBy === 'string') setSortBy(q.dpSortBy);
    if (q.dpSortDir === 'desc' || q.dpSortDir === 'asc')
      setSortDir(q.dpSortDir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);

  useEffect(() => {
    if (!didInitFromUrl.current) return;
    const nextQuery: Record<string, any> = { ...router.query };
    const setOrDelete = (key: string, value: string, isDefault: boolean) => {
      if (isDefault) delete nextQuery[key];
      else nextQuery[key] = value;
    };
    setOrDelete('dpSearch', searchQuery, !searchQuery);
    setOrDelete('dpPage', String(currentPage), currentPage <= 1);
    setOrDelete(
      'dpPageSize',
      String(pageSize),
      pageSize === PREVIEW_PAGE_SIZE_OPTIONS[0]
    );
    setOrDelete('dpSortBy', sortBy, !sortBy);
    setOrDelete('dpSortDir', sortDir, sortDir === 'asc');
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, {
      shallow: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, currentPage, pageSize, sortBy, sortDir]);

  // Reset to page 1 whenever the result set can change shape, but not on the
  // very first render (that would stomp a deep-linked page number).
  const skipNextPageReset = useRef(true);
  useEffect(() => {
    if (skipNextPageReset.current) {
      skipNextPageReset.current = false;
      return;
    }
    setCurrentPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, sortBy, sortDir, pageSize]);

  const {
    data: liveData,
    isLoading,
    isFetching,
    error,
  } = useGetDataProductPreviewQuery({
    id: dataProductId,
    page: currentPage,
    pageSize,
    search: searchQuery,
    sortBy,
    sortDir,
  });

  // RTK Query treats every distinct {page, search, sortBy, sortDir} combo as
  // its own cache entry, so `liveData` goes undefined (and isLoading flips
  // back to true) on every sort/page/search change — swapping the whole
  // table for the spinner. Keep the last successful page on screen and use
  // isFetching's dim-overlay for "still working" instead of unmounting.
  const [displayData, setDisplayData] = useState(liveData);
  useEffect(() => {
    if (liveData) setDisplayData(liveData);
  }, [liveData]);
  useEffect(() => {
    setDisplayData(undefined);
  }, [dataProductId]);
  const data = displayData;

  const [triggerDownload, { isFetching: isDownloading }] =
    useLazyDownloadDataProductPreviewQuery();

  const handleSortClick = (colName: string) => {
    if (sortBy === colName) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(colName);
      setSortDir('asc');
    }
  };

  const handleDownload = async () => {
    try {
      const blob = await triggerDownload({
        id: dataProductId,
        search: searchQuery,
        sortBy,
        sortDir,
      }).unwrap();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${dataProductName || dataProductId}_preview.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e) {
      reportGlobalError(
        'data-product-preview-download-failed',
        t('dataProductDetails.downloadFailed') ||
          'Failed to download preview data'
      );
    }
  };

  const rows: any[] = useMemo(() => data?.rows ?? [], [data?.rows]);
  const columns: any[] = data?.columns ?? [];
  const filteredRowCount = data?.filtered_row_count ?? rows.length;

  const keyedRows = useMemo(
    () =>
      rows.map((row, idx) => ({ ...row, __rowKey: `${currentPage}-${idx}` })),
    [rows, currentPage]
  );

  const tableColumns: Column<any>[] = columns.map((col) => {
    const isSorted = sortBy === col.name;
    return {
      key: col.name,
      widthClass: PREVIEW_COLUMN_WIDTH_CLASS,
      header: (
        <button
          type="button"
          onClick={() => handleSortClick(col.name)}
          title={`${col.name} (${col.dtype})`}
          className="flex items-center gap-1.5 group w-full min-w-0 justify-start text-left"
        >
          <span className="flex flex-col items-start gap-0.5 min-w-0 flex-1">
            <span className="block max-w-full truncate">{col.name}</span>
            <span
              className={`max-w-full truncate text-[10px] font-normal px-1.5 py-0.5 rounded ${dtypeBadgeClass(col.dtype)}`}
            >
              {col.dtype}
            </span>
          </span>
          {isSorted ? (
            sortDir === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 text-gray-500 flex-shrink-0" />
            ) : (
              <ArrowDown className="w-3.5 h-3.5 text-gray-500 flex-shrink-0" />
            )
          ) : (
            <ChevronsUpDown className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-400 flex-shrink-0" />
          )}
        </button>
      ),
      render: (row) => {
        const text = String(row[col.name]);
        return (
          <span className="block truncate text-xs text-black" title={text}>
            {highlightMatch(text, searchQuery)}
          </span>
        );
      },
    };
  });

  // Only take over the whole tab for loading/error state when there's no
  // previously-loaded page to fall back on — otherwise keep showing it,
  // dimmed via isFetching below, while a sort/page/search request is in flight.
  if (isLoading && !data)
    return (
      <div className="flex items-center justify-center py-24">
        <PageLoader />
      </div>
    );
  if (error && !data) {
    const detail = (error as any)?.data?.error ?? (error as any)?.error;
    return (
      <ErrorState
        title={t('dataProductDetails.errorLoadingPreview')}
        description={typeof detail === 'string' ? detail : undefined}
      />
    );
  }
  // total_rows reflects the whole dataset, unaffected by the current search —
  // only bail out here when there's genuinely nothing to preview.
  if (!data || (data.total_rows ?? 0) === 0)
    return (
      <EmptyState
        variant="flat"
        icon={Database}
        title={t('dataProductDetails.noDataToPreview')}
      />
    );

  return (
    <div className="mt-2" data-testid="preview-table">
      {!hideMeta && (
        <p className="text-xs text-gray-600 mb-2">
          {t('dataProductDetails.previewMeta') ||
            'Showing first 10 rows (masked where sensitive).'}
        </p>
      )}
      <div className="flex items-center gap-3 mb-3">
        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={
            t('dataProductDetails.searchPreview') || 'Search preview data...'
          }
          data-testid="preview-search"
        />
        <button
          type="button"
          onClick={handleDownload}
          disabled={isDownloading}
          data-testid="preview-download"
          className="flex-shrink-0 flex items-center gap-2 h-10 px-4 rounded-lg border border-gray-200 bg-white text-[13px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isDownloading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          {t('dataProductDetails.downloadCsv') || 'Download CSV'}
        </button>
      </div>
      <div
        className={
          isFetching
            ? 'opacity-60 pointer-events-none transition-opacity'
            : 'transition-opacity'
        }
      >
        <EntityTable
          columns={tableColumns}
          rows={keyedRows}
          rowKey={(row) => row.__rowKey}
          minWidthClass="min-w-0"
          stickyHeader
          bodyMaxHeightClass="max-h-[60vh]"
          emptyState={
            <div className="py-12 flex flex-col items-center gap-3">
              <EmptyState
                variant="flat"
                icon={Database}
                title={t('dataProductDetails.noSearchResults', {
                  query: searchQuery,
                })}
                description={t('dataProductDetails.tryDifferentSearch')}
              />
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[13px] font-medium text-primary hover:underline"
              >
                {t('dataProductDetails.clearSearch') || 'Clear search'}
              </button>
            </div>
          }
          footer={
            <div className="px-3 lg:px-5 py-3 border-t border-gray-100">
              <Pagination
                currentPage={currentPage}
                totalItems={filteredRowCount}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                pageSizeOptions={PREVIEW_PAGE_SIZE_OPTIONS}
                onPageSizeChange={setPageSize}
                variant="numbered"
                isLoading={isFetching}
              />
            </div>
          }
        />
      </div>
    </div>
  );
}

export default function DataProductDetailsPage() {
  const router = useRouter();
  const { id } = router.query;
  const [activeTab, setActiveTab] = useState<TabId>('general');
  const { t } = useTranslation();
  const { formatDate } = useDateFormat();
  const [isAccessManagementDialogOpen, setIsAccessManagementDialogOpen] =
    useState<boolean>(false);
  const [isShareUIVisible, setIsShareUIVisible] = useState<boolean>(false);
  const [isConformityOpen, setIsConformityOpen] = useState<boolean>(false);
  const [isEditOpen, setIsEditOpen] = useState<boolean>(false);

  const productId = Array.isArray(id) ? id[0] : id;
  const shareButtonRef = useRef<HTMLButtonElement>(null);

  const { data: hasDataResp, isLoading: hasDataLoading } =
    useGetDataProductHasDataQuery(
      { dataProductId: productId || '' },
      { skip: !productId }
    );

  const [deleteTarget, setDeleteTarget] = useState<{
    productId: string;
    dagId: string;
  } | null>(null);

  const showDataProductDeleteConfirmModal = (
    productId: string,
    dagId: string
  ) => setDeleteTarget({ productId, dagId });

  const {
    data: dataProduct,
    error: productError,
    isLoading: productLoading,
    refetch: refetchProduct,
  } = useGetDataProductQuery(productId || '', {
    skip: !productId,
  });

  const { data: processResponse } = useGetProcessQuery(dataProduct?.name);
  const process = (processResponse?.dags as DagDetails[])?.find(
    (dag) => dag.dag_id === dataProduct?.name
  );

  useSetLastBreadcrumb(dataProduct?.name);

  const dagSchedule = useDagSchedule(dataProduct?.name);
  const scheduleInterval = dagSchedule.scheduleLabel;
  const formattedNextExecution =
    dagSchedule.state !== 'ready'
      ? NO_SCHEDULE_LABEL
      : dagSchedule.nextRun === null || dagSchedule.nextRun === undefined
        ? t('dataProductDetails.nextExecutionOnceText')
        : formatDate(dagSchedule.nextRun);
  const scheduleHint =
    dagSchedule.state === 'restricted'
      ? t('dataProductDetails.scheduleRestrictedHint')
      : undefined;

  const {
    isLoading: rolesLoading,
    isError: rolesError,
    refetch: refetchRoles,
  } = useGetUserRolesQuery();

  const {
    data: permissionData,
    error: permissionError,
    isLoading: permissionLoading,
    refetch: refetchPermissions,
  } = useGetDataProductPermissionsByIdQuery(productId || '', {
    skip: !productId,
  });

  const hasPermission = (scope: DataProductScope) => {
    return permissionData?.scopes?.includes(scope);
  };

  // Only owners may list who has access; nobody else asks, so nobody else is refused.
  const canSeeAccessList = !!hasPermission(DataProductScope.own);
  const { data: usersAccessData } = useGetDataProductUsersQuery(
    { dp_id: productId },
    { skip: !productId || !canSeeAccessList }
  );

  const totalConsumers = (
    usersAccessData as { permissions: string[] }[] | undefined
  )?.filter((user) =>
    user.permissions?.some(
      (permission) => permission.toLowerCase() === DataProductScope.consume
    )
  ).length;

  const isOwner = () => hasPermission(DataProductScope.own);
  const isEditor = () => hasPermission(DataProductScope.edit);
  const isConsumer = () => hasPermission(DataProductScope.consume);

  const isPublic = dataProduct?.access_type === 'public';

  const { data: myRequestsData, refetch: refetchMyAccessRequests } =
    useGetMyAccessRequestsQuery();
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const isSuperAdmin = roleData?.user_data.role === 'super_admin';
  const existingRequest = myRequestsData?.requests?.find(
    (r) =>
      r.resource.id === productId &&
      (r.status === 'PENDING' || r.status === 'APPROVED')
  );

  const dataTabVisible =
    isOwner() ||
    isEditor() ||
    isConsumer() ||
    Boolean(dataProduct?.enable_preview && isPublic);

  const handleShareExternally = () => {
    setIsShareUIVisible(!isShareUIVisible);
  };

  const handleHideShareUI = () => {
    setIsShareUIVisible(false);
  };

  const handleTabChange = (tab: TabId) => {
    setActiveTab(tab);
    const nextQuery = { ...router.query };
    if (tab === 'governance') {
      nextQuery.tab = DATA_PRODUCT_TAB_QUERY_VALUES.governance;
    } else if (nextQuery.tab) {
      delete nextQuery.tab;
      router.replace(
        { pathname: router.pathname, query: nextQuery },
        undefined,
        { shallow: true }
      );
      return;
    } else {
      return;
    }
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, {
      shallow: true,
    });
  };

  const { hasPermission: hasOrgScopePermission } = usePermission();

  // Where the user opened this product from decides what Back says and does,
  // and the middle step of the breadcrumbs: a product opened from the Data
  // Catalog must not look like one of "My Data Products". With no known origin
  // (a notification, an access request...) Back returns to the page the user was
  // on, or to My Data Products when there is none (a link opened in a new tab).
  const origin = parseDataProductOrigin(router.query.from);
  const backLabel = t(
    origin ? DATA_PRODUCT_ORIGINS[origin].backLabelKey : 'dataProduct.back'
  );
  const originCrumb = origin ? DATA_PRODUCT_ORIGINS[origin].crumb : null;
  useSetBreadcrumbMiddle(
    originCrumb
      ? [{ label: t(originCrumb.labelKey), href: originCrumb.href }]
      : []
  );

  const backToList = useCallback(() => {
    if (origin) {
      router.push(DATA_PRODUCT_ORIGINS[origin].href);
    } else if (window.history.length > 1) {
      router.back();
    } else {
      router.push(DATA_PRODUCT_ORIGINS['my-data-products'].href);
    }
  }, [router, origin]);

  useEffect(() => {
    if (productError?.status === 401) {
      backToList();
    }
  }, [productError, backToList]);

  useEffect(() => {
    const canViewGovernance = canSeeAccessList;
    if (
      router.query.tab === DATA_PRODUCT_TAB_QUERY_VALUES.governance &&
      canViewGovernance
    ) {
      setActiveTab('governance');
    }
  }, [router.query.tab, canSeeAccessList]);

  if (roleLoading || productLoading) {
    return (
      <Layout>
        <TopBar />
        <div className="flex flex-col gap-6 min-w-0 w-full">
          <BackButton label={backLabel} onClick={backToList} />
          <div className="bg-white rounded-[16px] border border-gray-200 min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        </div>
      </Layout>
    );
  }

  if (isSuperAdmin) {
    return (
      <Layout>
        <TopBar />
        <NotFound />
      </Layout>
    );
  }

  const notFoundState = (
    <Layout>
      <TopBar />
      <div className="flex justify-center items-center min-h-[calc(100vh_-_6rem)] sm:min-h-[calc(100vh_-_7rem)] lg:min-h-[calc(100vh_-_10rem)]">
        <EmptyState
          variant="flat"
          icon={Package}
          title={t('dataProductDetails.productNotFound')}
          description={t('dataProductDetails.productNotFoundDescription')}
        >
          <BackButton label={backLabel} onClick={backToList} />
        </EmptyState>
      </div>
    </Layout>
  );

  if ((productError as any)?.status === 404) {
    return notFoundState;
  }

  if (productError) {
    return (
      <Layout>
        <TopBar />
        <div className="flex justify-center items-center min-h-[calc(100vh_-_6rem)] sm:min-h-[calc(100vh_-_7rem)] lg:min-h-[calc(100vh_-_10rem)]">
          <ErrorState
            title={t('dataProductDetails.errorLoadingProductDetails')}
            description={t('dataProductDetails.errorLoadingProductDescription')}
            onRetry={refetchProduct}
            retryLabel={t('buttons.retry')}
            onHome={backToList}
            homeLabel={backLabel}
          />
        </div>
      </Layout>
    );
  }

  if (!dataProduct) {
    return notFoundState;
  }

  if (rolesLoading || permissionLoading) return <Loading />;
  if (!hasOrgScopePermission('data-product:read')) {
    return (
      <Layout>
        <NotFound />
      </Layout>
    );
  }

  if (rolesError || permissionError) {
    return (
      <Layout>
        <TopBar />
        <div className="flex justify-center items-center min-h-[calc(100vh_-_6rem)] sm:min-h-[calc(100vh_-_7rem)] lg:min-h-[calc(100vh_-_10rem)]">
          <ErrorState
            title={t('dataProductDetails.errorLoadingPermissions')}
            description={t(
              'dataProductDetails.errorLoadingPermissionsDescription'
            )}
            onRetry={() => {
              refetchRoles();
              refetchPermissions();
            }}
            retryLabel={t('buttons.retry')}
            onHome={backToList}
            homeLabel={backLabel}
          />
        </div>
      </Layout>
    );
  }

  const ownerName =
    dataProduct.team?.members?.find((m: TeamMember) => m.role === 'owner')
      ?.name ?? t('common.notSet');

  const tabLabels: Record<TabId, string> = {
    general: t('dataProductDetails.firstTabGeneral'),
    inputPorts: t('dataProductDetails.firstTabInputPorts'),
    outputPorts: t('dataProductDetails.firstTabOutputPorts'),
    data: t('dataProductDetails.firstTabData'),
    execution: t('dataProductDetails.secondTabExecution'),
    charts: t('dataProductDetails.secondTabChart'),
    gisStudio: t('dataProductDetails.gisStudio.tab'),
    quality: t('dataProductDetails.quality.tab'),
    lineage: t('dataProductDetails.secondTabLineage'),
    auditTrail: t('dataProductDetails.firstTabAuditTrail'),
    governance: t('dataProductDetails.firstTabGovernance'),
  };

  const tabItems: TabItem<TabId>[] = availableDataProductTabs({
    dataTabVisible,
    isConsumer: isOwner() || isEditor() || isConsumer(),
    isEditor: isOwner() || isEditor(),
    isOwner: canSeeAccessList,
    chartsEnabled: isModuleEnabled('charts'),
    gisStudioEnabled: gisStudioFeatureEnabled,
    hasConsume: hasPermission(DataProductScope.consume) === true,
    datahubEnabled: isModuleEnabled('datahub'),
  }).map((key) => ({ key, label: tabLabels[key] }));

  return (
    <Layout>
      <TopBar />
      <RequestAccessModal
        product={isAccessManagementDialogOpen ? dataProduct : null}
        onClose={() => setIsAccessManagementDialogOpen(false)}
        onSuccess={refetchMyAccessRequests}
      />

      <div className="flex flex-col gap-6 min-w-0 w-full">
        {/* Header */}
        <div className="flex flex-col gap-4">
          {/* Breadcrumb */}
          <BackButton label={backLabel} onClick={backToList} />

          {/* Title + meta (left) · Action buttons (right) */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="flex flex-col gap-3 min-w-0">
              <PageHeading title={dataProduct.name} className="mb-0" />
              <div className="flex items-center gap-2 flex-wrap">
                <AccessTypeBadge accessType={dataProduct.access_type} />
                <ConformityBadge
                  conformity={dataProduct.conformity}
                  onClick={() => setIsConformityOpen((open) => !open)}
                  expanded={isConformityOpen}
                />
              </div>
              {isConformityOpen && dataProduct.conformity && (
                <ConformityChecklist
                  conformity={dataProduct.conformity}
                  contractId={dataProduct.data_contract ?? undefined}
                />
              )}
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-2 shrink-0">
              {(isOwner() || isEditor()) && (
                <div className="relative">
                  <Button
                    ref={shareButtonRef}
                    variant="neutral"
                    icon={Share2}
                    data-share-button
                    onClick={handleShareExternally}
                  >
                    {t('dataProduct.share.title')}
                  </Button>
                  <ShareDataProductModal
                    isOpen={isShareUIVisible}
                    onClose={handleHideShareUI}
                    dataProduct={dataProduct}
                    buttonRef={shareButtonRef}
                    dataProductId={productId as string}
                    ownerId={
                      dataProduct.team?.members?.find(
                        (m: TeamMember) => m.role === 'owner'
                      )?.id
                    }
                  />
                </div>
              )}

              {(isOwner() || isEditor()) && (
                <Button
                  variant="neutral"
                  icon={Edit3}
                  onClick={() => setIsEditOpen(true)}
                  title={t('buttons.edit')}
                >
                  <span className="hidden sm:inline">{t('buttons.edit')}</span>
                </Button>
              )}

              {isOwner() && (
                <Button
                  variant="outline-danger"
                  icon={Trash2}
                  onClick={() =>
                    showDataProductDeleteConfirmModal(
                      productId ? productId : '',
                      dataProduct.name
                    )
                  }
                >
                  {t('buttons.delete')}
                </Button>
              )}

              {(isOwner() || isEditor()) && dataProduct && (
                <EditDataProduct
                  isOpen={isEditOpen}
                  onClose={() => setIsEditOpen(false)}
                  formDataInput={dataProduct}
                />
              )}
            </div>
          </div>
        </div>

        {/* Access status banner — color tracks the current request state */}
        {isPublic && !isOwner() && !isEditor() && !isConsumer() && (
          <div
            className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 px-5 py-3.5 rounded-xl border transition-colors duration-300 ${
              existingRequest?.status === 'PENDING'
                ? 'bg-orange-50 border-orange-200'
                : existingRequest?.status === 'APPROVED'
                  ? 'bg-green-50/50 border-green-200/60'
                  : 'bg-primary/[0.05] border-primary/20'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  existingRequest?.status === 'PENDING'
                    ? 'bg-orange-100'
                    : existingRequest?.status === 'APPROVED'
                      ? 'bg-green-100/80'
                      : 'bg-primary/10'
                }`}
              >
                {existingRequest?.status === 'PENDING' ? (
                  <Clock className="w-4 h-4 text-orange-600" />
                ) : existingRequest?.status === 'APPROVED' ? (
                  <Eye className="w-4 h-4 text-green-600" />
                ) : dataProduct?.enable_preview ? (
                  <Eye className="w-4 h-4 text-primary" />
                ) : (
                  <Lock className="w-4 h-4 text-primary" />
                )}
              </div>
              <div className="min-w-0">
                <p
                  className={`text-sm font-semibold ${
                    existingRequest?.status === 'PENDING'
                      ? 'text-orange-700'
                      : existingRequest?.status === 'APPROVED'
                        ? 'text-green-800'
                        : 'text-primary-700'
                  }`}
                >
                  {dataProduct?.enable_preview
                    ? t('accessManagement.previewAccessTitle') ||
                      'Preview access'
                    : t('accessManagement.noAccessTitle') || 'Access required'}
                </p>
                <p
                  className={`text-xs mt-0.5 ${
                    existingRequest?.status === 'PENDING'
                      ? 'text-orange-600'
                      : existingRequest?.status === 'APPROVED'
                        ? 'text-green-600'
                        : 'text-primary-hover'
                  }`}
                >
                  {dataProduct?.enable_preview
                    ? t('accessManagement.previewAccessDesc') ||
                      'You can browse the data preview. Request full access to unlock execution history, charts, and more.'
                    : t('accessManagement.noAccessDesc') ||
                      "Request access to explore this data product's full capabilities."}
                </p>
              </div>
            </div>
            <div className="shrink-0">
              {existingRequest?.status === 'PENDING' ? (
                <span className="flex items-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-orange-50 text-orange-600 border border-orange-200">
                  <Clock className="w-4 h-4" />
                  {t('accessManagement.requestPending')}
                </span>
              ) : existingRequest?.status === 'APPROVED' ? (
                <span className="flex items-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-green-100 text-green-800 border border-green-300/70">
                  {t('accessManagement.accessGranted')}
                </span>
              ) : (
                <Button
                  variant="primary"
                  icon={KeyRound}
                  onClick={() => setIsAccessManagementDialogOpen(true)}
                >
                  {t('accessManagement.requestAccessBtn')}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Summary stat bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard
            variant="hero"
            label={t('dataProductDetails.firstCardOwnerLabel')}
            value={ownerName}
            icon={User}
            accent="bg-purple-50 text-purple-500"
          />
          <StatCard
            variant="hero"
            label={t('dataProductDetails.thirdCardTotalConsumersLabel')}
            value={totalConsumers ?? '—'}
            icon={Users}
            accent="bg-blue-50 text-blue-500"
          />
          <StatCard
            variant="hero"
            label={t('dataProductDetails.secondCardScheduleIntervalLabel')}
            value={<span className="font-mono">{scheduleInterval}</span>}
            hint={scheduleHint}
            loading={dagSchedule.state === 'loading'}
            icon={Clock}
            accent="bg-amber-50 text-amber-500"
          />
          <StatCard
            variant="hero"
            label={t('dataProductDetails.secondCardNextExecutionLabel')}
            value={formattedNextExecution}
            hint={scheduleHint}
            loading={dagSchedule.state === 'loading'}
            icon={CalendarDays}
            accent="bg-primary/10 text-primary"
          />
        </div>

        {/* Unified tab bar
            Access control matrix:
              Viewer  (no role, public product):   General · Input Ports · Output Ports · Quality
              Viewer  (enable_preview=true):       + Data
              Consumer:                            + Data · Execution · Charts · GIS Studio
              Editor:                              + Audit Trail · Governance
              Owner:                               (same as Editor) */}
        <Tabs
          tabs={tabItems}
          activeKey={activeTab}
          onChange={handleTabChange}
          className="mb-0"
        />

        {/* Tab content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            {activeTab === 'general' && (
              <GeneralDataProducts dataProduct={dataProduct} />
            )}
            {activeTab === 'inputPorts' && (
              <InputPorts dataProduct={dataProduct} />
            )}
            {activeTab === 'outputPorts' && (
              <OutputPorts dataProduct={dataProduct} />
            )}
            {activeTab === 'data' &&
              dataTabVisible &&
              (isOwner() || isEditor() || isConsumer() ? (
                hasDataLoading ? (
                  <div className="bg-white rounded-lg border border-hairline overflow-hidden min-h-[463px] flex items-center justify-center">
                    <PageLoader />
                  </div>
                ) : hasDataResp?.has_data ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-gray-500">
                        {t('dataProductDetails.previewMeta') ||
                          'Showing first 10 rows (masked where sensitive).'}
                      </p>
                    </div>
                    <DataProductPreviewTab
                      dataProductId={productId as string}
                      dataProductName={dataProduct?.name}
                      hideMeta
                    />
                  </div>
                ) : (
                  <EmptyState
                    icon={Database}
                    title={
                      t('dataProductDetails.dataTabEmptyTitle') ||
                      'No Data Available'
                    }
                    description={
                      t('dataProductDetails.dataTabEmptyDesc') ||
                      'Data will appear here once the pipeline has run and records have been ingested into this data product.'
                    }
                  />
                )
              ) : (
                <DataProductPreviewTab
                  dataProductId={productId as string}
                  dataProductName={dataProduct?.name}
                />
              ))}
            {activeTab === 'execution' &&
              (isOwner() || isEditor() || isConsumer()) && (
                <ExecutionHistory
                  dagId={dataProduct.name}
                  isOwner={isOwner()}
                  createdAt={dataProduct.created_at}
                />
              )}
            {activeTab === 'charts' &&
              isModuleEnabled('charts') &&
              (isOwner() || isEditor() || isConsumer()) && (
                <Charts
                  createChartUrl={process?.dataset_url ?? null}
                  dagId={dataProduct.name}
                />
              )}
            {activeTab === 'gisStudio' &&
              gisStudioFeatureEnabled &&
              hasPermission(DataProductScope.consume) === true && (
                <GisStudioTab dataProductId={productId as string} />
              )}
            {activeTab === 'quality' && (
              <QualityTab dataProductId={productId as string} />
            )}
            {activeTab === 'lineage' && isModuleEnabled('datahub') && (
              <DataProductLineage
                dataProductId={productId}
                dataProductName={dataProduct.name}
              />
            )}
            {activeTab === 'auditTrail' && (isOwner() || isEditor()) && (
              <AuditTrail dataProduct={dataProduct} />
            )}
            {activeTab === 'governance' && canSeeAccessList && (
              <GovernanceDataProductsTab dpId={dataProduct.id} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {deleteTarget && (
        <Delete
          productId={deleteTarget.productId}
          dagId={deleteTarget.dagId}
          hideModal={() => setDeleteTarget(null)}
          handleCancel={() => setDeleteTarget(null)}
          onDeleteError={(message) =>
            reportGlobalError('data-product-delete-failed', message)
          }
        />
      )}
    </Layout>
  );
}
