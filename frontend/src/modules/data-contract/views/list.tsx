import { useState, useEffect } from 'react';
import { FileText } from 'lucide-react';
import { useRouter } from 'next/router';
import GridListToggle from '@/common/components/ui/GridListToggle';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { useSelector } from 'react-redux';
import ContractCard from '../components/ContractCard';
import { useTranslation } from 'react-i18next';
import { AddDataContract } from './add';
import { useListDataContractsQuery } from '../data-contract';
import type { DataContract } from '../interface';
import { useSearch } from '@/common/contexts/SearchContext';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { selectCurrentUserId } from '@/modules/auth/auth';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import PageHeading from '@/common/components/ui/PageHeading';
import Pagination from '@/common/components/ui/Pagination';
import Tabs from '@/common/components/ui/Tabs';
import Button from '@/common/components/ui/Button';

const PAGE_SIZE = 6;
type Tab = 'mine' | 'shared';

export default function DataContractsList() {
  const { searchQuery, setSearchQuery } = useSearch();
  const [addComponent, setAddComponent] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTab, setActiveTab] = useState<Tab>('mine');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [successAction, setSuccessAction] = useState<
    'create' | 'delete' | null
  >(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const { t } = useTranslation();
  const currentUserId = useSelector(selectCurrentUserId);
  const router = useRouter();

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

  // @ts-ignore
  const { data, isLoading } = useListDataContractsQuery({
    searchName: searchQuery,
  });

  const allContracts: DataContract[] = Array.isArray(data) ? data : [];

  /* split by ownership */
  const myContracts = allContracts.filter((c) =>
    c.team?.some((m) => m.role === 'owner' && m.userID === currentUserId)
  );
  const sharedContracts = allContracts.filter(
    (c) =>
      !c.team?.some((m) => m.role === 'owner' && m.userID === currentUserId)
  );
  const tabContracts = activeTab === 'mine' ? myContracts : sharedContracts;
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

  /* ── Skeleton ── */
  const renderSkeletons = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="animate-pulse bg-white border border-[#EBE6E8] rounded-[8px] p-[25px]"
        >
          <div className="flex justify-between mb-4">
            <div className="h-7 bg-gray-200 rounded w-2/3" />
            <div className="h-6 bg-gray-200 rounded-full w-16" />
          </div>
          <div className="space-y-4">
            <div className="h-5 bg-gray-200 rounded w-1/2" />
            <div className="h-5 bg-gray-200 rounded w-1/3" />
            <div className="h-5 bg-gray-200 rounded w-2/5" />
          </div>
          <div className="mt-4 h-9 bg-gray-200 rounded-[6px]" />
        </div>
      ))}
    </div>
  );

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
            className="w-full sm:w-auto"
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

          <div className="w-full sm:w-auto">
            <GridListToggle value={viewMode} onChange={setViewMode} stretch />
          </div>
        </div>
      </div>

      {/* ── Tabs ── */}
      <Tabs<Tab>
        tabs={[
          {
            key: 'mine',
            label: t('dataContract.tabs.mine') || 'My Contracts',
            count: myContracts.length,
          },
          {
            key: 'shared',
            label: t('dataContract.tabs.shared') || 'Shared with me',
            count: sharedContracts.length,
          },
        ]}
        activeKey={activeTab}
        onChange={handleTabChange}
      />

      {/* ── Content ── */}
      {isLoading ? (
        renderSkeletons()
      ) : contracts.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={
            searchQuery
              ? t('dataContract.noSearchResults', { query: searchQuery })
              : t('dataContract.noContractsFoundMessage')
          }
          description={
            searchQuery
              ? t('dataContract.tryDifferentSearch')
              : activeTab === 'mine'
                ? t('dataContract.getStartedCreating')
                : t('dataContract.noSharedContracts') ||
                  'No shared contracts yet.'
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

      {addComponent && (
        <AddDataContract
          panelState={addComponent}
          closePanel={() => setAddComponent(false)}
          onSuccess={() => setSuccessAction('create')}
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
              : t('dataContract.deleteDataContract.deleteDataContractSuccess')
          }
          confirmLabel={t('buttons.close')}
          onClose={() => setSuccessAction(null)}
        />
      )}
    </div>
  );
}
