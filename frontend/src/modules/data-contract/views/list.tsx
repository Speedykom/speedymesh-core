import { useState, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { selectTourFilterOpenRequest } from '@/common/redux/TourSlice';
import { useTourWindow } from '@/common/components/tour/useTourWindow';
import { FileText } from 'lucide-react';
import { useRouter } from 'next/router';
import GridListToggle from '@/common/components/ui/GridListToggle';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { EmptyState } from '@/common/components/ui/EmptyState';
import ContractCard from '../components/ContractCard';
import { useTranslation } from 'react-i18next';
import { AddDataContract } from './add';
import { EditDataContract } from './edit';
import { useListDataContractsQuery } from '../data-contract';
import type { DataContract } from '../interface';
import { useSearch } from '@/common/contexts/SearchContext';
import { SearchInput } from '@/common/components/ui/SearchInput';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import PageHeading from '@/common/components/ui/PageHeading';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Pagination from '@/common/components/ui/Pagination';
import Tabs from '@/common/components/ui/Tabs';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useErrorFlash } from '@/common/hooks/use-error-flash';
import ListSearchResults from '@/modules/search/components/ListSearchResults';
import { MIN_QUERY_LENGTH } from '@/modules/search/components/SearchPalette';
import { normalizeListQuery } from '@/modules/search/utils/listSearch';
import {
  useBadgeCounts,
  useMarkSeenWhileOpen,
} from '@/common/hooks/use-badge-counts';

const PAGE_SIZE = 6;
type Tab = 'mine' | 'team' | 'granted';

export default function DataContractsList() {
  const { searchQuery, setSearchQuery } = useSearch();
  const [addComponent, setAddComponent] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTab, setActiveTab] = useState<Tab>('mine');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [successAction, setSuccessAction] = useState<
    'create' | 'update' | 'delete' | null
  >(null);
  const [contractToEditId, setContractToEditId] = useState<string | null>(null);
  // One banner above the grid for a per-card delete failure, rather than
  // nested inside the specific card — matches how request-list.tsx already
  // shows a per-row approve/reject failure at the list level. useErrorFlash
  // drives the traveling-stroke highlight on the banner so a fresh failure
  // draws the eye even if the message text is identical to the last one.
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { flashKey, flashClassName, triggerFlash } = useErrorFlash();
  const deleteErrorRef = useRef<HTMLDivElement>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const { t } = useTranslation();
  // The guided tour opens the filters on its filter step.
  const tourWantsFilterOpen = useSelector(selectTourFilterOpenRequest);
  // The tour can open the create window itself, and ends a walkthrough of it
  // when it is saved or closed.
  const tourWindow = useTourWindow('create-contract');
  const router = useRouter();

  const handleDeleteError = (message: string) => {
    setDeleteError(message);
    triggerFlash();
  };

  // Keyed on flashKey rather than deleteError, so a repeat of the same
  // failure (identical message, banner already showing) still scrolls it
  // back into view if the user has scrolled away.
  useEffect(() => {
    if (deleteError) {
      deleteErrorRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flashKey]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  // Show the success popup after a contract is deleted from the detail page.
  useEffect(() => {
    if (router.query.deleted) {
      setSuccessAction('delete');
      const rest = { ...router.query };
      delete rest.deleted;
      router.replace({ pathname: router.pathname, query: rest }, undefined, {
        shallow: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.query.deleted]);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, activeTab]);

  // A query goes to the global search, which matches column names too and
  // lists the caller's contracts and the active ones of others; without one
  // the page keeps its listing and its tabs.
  const query = normalizeListQuery(searchQuery);
  const searching = query.length >= MIN_QUERY_LENGTH;
  // @ts-ignore
  const { data, isLoading, refetch } = useListDataContractsQuery(
    { searchName: query },
    { skip: searching }
  );
  const newGranted = useBadgeCounts().data_contracts.granted;
  // While searching, the list is skipped and the granted tab is not on screen.
  useMarkSeenWhileOpen(
    'contracts_granted',
    activeTab === 'granted' && !searching,
    newGranted,
    refetch
  );

  const allContracts: DataContract[] = Array.isArray(data) ? data : [];

  /* split by why the caller may read each one, as the server says */
  const myContracts = allContracts.filter((c) => c.access === 'owner');
  const teamContracts = allContracts.filter((c) => c.access === 'team');
  const grantedContracts = allContracts.filter((c) => c.access === 'granted');
  const tabContracts =
    activeTab === 'mine'
      ? myContracts
      : activeTab === 'team'
        ? teamContracts
        : grantedContracts;
  const contracts =
    statusFilter === 'all'
      ? tabContracts
      : tabContracts.filter((c) => c.status === statusFilter);

  const statusCounts = {
    all: tabContracts.length,
    active: tabContracts.filter((c) => c.status === 'active').length,
    draft: tabContracts.filter((c) => c.status === 'draft').length,
    deprecated: tabContracts.filter((c) => c.status === 'deprecated').length,
  };

  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pageContracts = contracts.slice(startIdx, startIdx + PAGE_SIZE);

  const handleTabChange = (tab: Tab) => {
    setActiveTab(tab);
    setStatusFilter('all');
    setCurrentPage(1);
  };

  return (
    <div className="min-h-full">
      {/* ── Page title ── */}
      <PageHeading
        title={t('dataContract.pageTitle') || 'Data Contracts'}
        subtitle={
          t('dataContract.pageSubtitle') ||
          'Manage and explore your data contracts ecosystem.'
        }
      />

      {deleteError && (
        <div className="mb-5" ref={deleteErrorRef}>
          <InlineAlert
            key={flashKey}
            variant="error"
            message={deleteError}
            onDismiss={() => setDeleteError(null)}
            data-testid="dc-list-delete-error"
            className={flashClassName}
          />
        </div>
      )}

      {/* ── Search bar + Filter + Create button ── */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 mb-5">
        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={
            t('dataContract.searchPlaceholder') ||
            'Search for data contracts by name'
          }
        />

        {/* Every control gets its own full-width row on mobile, same
            treatment as the data products toolbar — long labels ("Create
            Data Contract") can't be squeezed into shared/half-width rows
            without overflowing. Reverts to one natural-width row from sm: up. */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 w-full sm:w-auto">
          <Button
            variant="primary"
            size="lg"
            icon={FileText}
            onClick={() => setAddComponent(true)}
            data-testid="dc-add-button"
            className="w-full sm:w-auto"
          >
            {t('dataContract.addDataContract.createContractButton') ||
              'Create Data Contract'}
          </Button>
          <FilterPanel
            className={searching ? 'hidden' : 'w-full sm:w-auto'}
            testId="contracts-filter"
            forceOpen={tourWantsFilterOpen}
            activeCount={statusFilter !== 'all' ? 1 : 0}
            onClear={() => setStatusFilter('all')}
            label={t('adminsManagement.filtersBtn')}
            clearLabel={t('buttons.clear')}
            sections={[
              {
                type: 'radio-list',
                label: t('adminsManagement.filterStatus'),
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  {
                    value: 'all',
                    label: t('adminsManagement.filter_all'),
                    count: statusCounts.all,
                    dot: null,
                  },
                  {
                    value: 'active',
                    label: t('dataContract.addDataContract.status.active'),
                    count: statusCounts.active,
                    dot: '#059669',
                  },
                  {
                    value: 'draft',
                    label: t('dataContract.addDataContract.status.draft'),
                    count: statusCounts.draft,
                    dot: '#9ca3af',
                  },
                  {
                    value: 'deprecated',
                    label: t('dataContract.addDataContract.status.deprecated'),
                    count: statusCounts.deprecated,
                    dot: '#d97706',
                  },
                ],
              },
            ]}
          />

          {!searching && (
            <div className="w-full sm:w-auto">
              <GridListToggle value={viewMode} onChange={setViewMode} stretch />
            </div>
          )}
        </div>
      </div>

      {/* ── Tabs ── */}
      {!searching && (
        <Tabs<Tab>
          tabs={[
            {
              key: 'mine',
              label: t('dataContract.tabs.mine') || 'My Contracts',
              count: myContracts.length,
            },
            {
              key: 'team',
              label: t('dataContract.tabs.team'),
              count: teamContracts.length,
            },
            {
              key: 'granted',
              label: t('dataContract.tabs.granted'),
              count: grantedContracts.length,
              newCount: newGranted,
            },
          ]}
          activeKey={activeTab}
          formatNew={(count) => t('menu.newPill', { count })}
          onChange={handleTabChange}
        />
      )}

      {/* ── Content ── */}
      <div data-testid="contracts-list">
        {searching ? (
          <ListSearchResults q={query} type="data_contract" />
        ) : isLoading ? (
          <div className="bg-white rounded-[16px] border border-gray-200 min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        ) : contracts.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={
              query
                ? t('dataContract.noSearchResults', { query })
                : t('dataContract.noContractsFoundMessage')
            }
            description={
              query
                ? t('dataContract.tryDifferentSearch')
                : activeTab === 'mine'
                  ? t('dataContract.getStartedCreating')
                  : activeTab === 'team'
                    ? t('dataContract.noTeamContracts')
                    : t('dataContract.noGrantedContracts')
            }
          />
        ) : (
          <>
            {/* Card grid — 3 columns, 24 px gap */}
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'
                  : 'flex flex-col gap-3'
              }
              data-testid="dc-list"
            >
              {pageContracts.map((contract: DataContract) => (
                <div key={contract.id} data-testid="dc-card-item">
                  <ContractCard
                    id={contract.id}
                    title={contract.name}
                    version={contract.version}
                    description={contract.description}
                    status={contract.status}
                    team={contract.team}
                    variant={viewMode}
                    onDeleted={() => setSuccessAction('delete')}
                    onEdit={() => setContractToEditId(contract.id)}
                    onDeleteError={handleDeleteError}
                  />
                </div>
              ))}
            </div>

            {/* ── Pagination ── */}
            <Pagination
              currentPage={currentPage}
              totalItems={contracts.length}
              pageSize={PAGE_SIZE}
              onPageChange={setCurrentPage}
              className="mt-6"
            />
          </>
        )}
      </div>

      {(addComponent || tourWindow.shown) && (
        <AddDataContract
          panelState={addComponent || tourWindow.shown}
          closePanel={() => {
            // The tour opened it and closes it when it moves on.
            if (tourWindow.shown) return;
            setAddComponent(false);
            tourWindow.end();
          }}
          onSuccess={() => setSuccessAction('create')}
        />
      )}

      {contractToEditId && (
        <EditDataContract
          panelState
          contractId={contractToEditId}
          closePanel={() => setContractToEditId(null)}
          refetch={refetch}
          onSuccess={() => setSuccessAction('update')}
        />
      )}

      {successAction && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t(`dataContract.actionSuccess.${successAction}`)}
          message={
            successAction === 'create'
              ? t('dataContract.addDataContract.successMessage')
              : successAction === 'update'
                ? t('dataContract.editDataContract.successMessage')
                : t('dataContract.deleteDataContract.deleteDataContractSuccess')
          }
          confirmLabel={t('buttons.close')}
          onClose={() => setSuccessAction(null)}
        />
      )}
    </div>
  );
}
