import { useState, useEffect } from 'react';
import { Search, Plus, ChevronLeft, ChevronRight } from 'lucide-react';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { useSelector } from 'react-redux';
import ContractCard from '../components/ContractCard';
import { useTranslation } from 'react-i18next';
import { AddDataContract } from './add';
import { useListDataContractsQuery } from '../data-contract';
import type { DataContract } from '../interface';
import { useSearch } from '@/common/contexts/SearchContext';
import { selectCurrentUserId } from '@/modules/auth/auth';

const PAGE_SIZE = 6;
type Tab = 'mine' | 'shared';

export default function DataContractsList() {
  const { searchQuery, setSearchQuery } = useSearch();
  const [localSearch, setLocalSearch] = useState(searchQuery);
  const [addComponent, setAddComponent] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTab, setActiveTab] = useState<Tab>('mine');
  const [statusFilter, setStatusFilter] = useState('all');
  const { t } = useTranslation();
  const currentUserId = useSelector(selectCurrentUserId);

  useEffect(() => {
    setCurrentPage(1);
    setSearchQuery(localSearch);
  }, [localSearch, setSearchQuery]);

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

  const totalPages = Math.ceil(contracts.length / PAGE_SIZE);
  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pageContracts = contracts.slice(startIdx, startIdx + PAGE_SIZE);
  const startItem = contracts.length > 0 ? startIdx + 1 : 0;
  const endItem = Math.min(startIdx + PAGE_SIZE, contracts.length);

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

  /* ── Empty state ── */
  const renderEmpty = () => (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mb-4">
        <Search className="w-7 h-7 text-gray-400" />
      </div>
      <p className="text-[18px] font-bold text-[#0B0B0B] mb-1">
        {localSearch
          ? t('dataContract.noSearchResults', { searchQuery: localSearch })
          : t('dataContract.noContractsFoundMessage')}
      </p>
      <p className="text-[14px] text-[#717171] mb-6">
        {localSearch
          ? t('dataContract.tryDifferentSearch')
          : activeTab === 'mine'
            ? t('dataContract.getStartedCreating')
            : t('dataContract.noSharedContracts') || 'No shared contracts yet.'}
      </p>
      {!localSearch && activeTab === 'mine' && (
        <button
          onClick={() => setAddComponent(true)}
          className="flex items-center gap-2 h-[42px] px-4 bg-[#56A09A] text-white text-[14px] font-medium rounded-[8px] hover:bg-[#4a908a] transition-colors"
        >
          <Plus className="w-4 h-4" />
          {t('dataContract.addDataContract.createContractButton') ||
            'Create Data Contract'}
        </button>
      )}
    </div>
  );

  return (
    <div className="min-h-full px-8 py-6">
      {/* ── Page title ── */}
      <div className="mb-6">
        <h1 className="text-[32px] font-normal leading-[48px] text-[#111827]">
          {t('dataContract.pageTitle') || 'Data Contracts'}
        </h1>
        <p className="text-[16px] text-[#6b7280] leading-6">
          {t('dataContract.pageSubtitle') ||
            'Manage and explore your data contracts ecosystem.'}
        </p>
      </div>

      {/* ── Search bar + Filter + Create button ── */}
      <div className="flex items-center gap-3 mb-5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9ca3af] pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={
              t('dataContract.searchPlaceholder') ||
              'Search for data contracts by name'
            }
            className="w-full h-[41px] pl-10 pr-4 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#56a09a]/20 focus:border-[#56a09a] transition-colors"
          />
        </div>

        <button
          onClick={() => setAddComponent(true)}
          className="flex items-center gap-2 h-[40px] px-5 bg-[#56a09a] hover:bg-[#4a908a] text-white text-[14px] rounded-[10px] transition-colors whitespace-nowrap"
          data-testid="dc-add-button"
        >
          <Plus className="w-4 h-4" />
          {t('dataContract.addDataContract.createContractButton') ||
            'Create Data Contract'}
        </button>

        <FilterPanel
          activeCount={statusFilter !== 'all' ? 1 : 0}
          onClear={() => setStatusFilter('all')}
          label={t('adminsManagement.filtersBtn')}
          clearLabel={t('adminsManagement.filterClear')}
          sections={[
            {
              type: 'radio-list',
              label: t('adminsManagement.filterStatus'),
              value: statusFilter,
              onChange: setStatusFilter,
              options: [
                { value: 'all',        label: t('adminsManagement.filter_all'),                    count: statusCounts.all,        dot: null },
                { value: 'active',     label: t('dataContract.addDataContract.status.active'),     count: statusCounts.active,     dot: '#059669' },
                { value: 'draft',      label: t('dataContract.addDataContract.status.draft'),      count: statusCounts.draft,      dot: '#9ca3af' },
                { value: 'deprecated', label: t('dataContract.addDataContract.status.deprecated'), count: statusCounts.deprecated, dot: '#d97706' },
              ],
            },
          ]}
        />
      </div>

      {/* ── Tabs ── */}
      <div className="flex items-center gap-1 border-b border-[#EBE6E8] mb-6">
        {(
          [
            {
              key: 'mine' as Tab,
              label: t('dataContract.tabs.mine') || 'My Contracts',
              count: myContracts.length,
            },
            {
              key: 'shared' as Tab,
              label: t('dataContract.tabs.shared') || 'Shared with me',
              count: sharedContracts.length,
            },
          ] as { key: Tab; label: string; count: number }[]
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => handleTabChange(tab.key)}
            className={`flex items-center gap-2 px-4 py-2.5 text-[14px] font-medium border-b-2 -mb-px transition-colors ${
              activeTab === tab.key
                ? 'border-[#56A09A] text-[#56A09A]'
                : 'border-transparent text-[#717171] hover:text-[#0B0B0B]'
            }`}
          >
            {tab.label}
            <span
              className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold ${
                activeTab === tab.key
                  ? 'bg-[#56A09A] text-white'
                  : 'bg-gray-100 text-[#717171]'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* ── Content ── */}
      {isLoading ? (
        renderSkeletons()
      ) : contracts.length === 0 ? (
        renderEmpty()
      ) : (
        <>
          {/* Card grid — 3 columns, 24 px gap */}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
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
                />
              </div>
            ))}
          </div>

          {/* ── Pagination ── */}
          {contracts.length > 0 &&
            (() => {
              const getPageNumbers = () => {
                const pages: (number | '...')[] = [];
                if (totalPages <= 7) {
                  for (let i = 1; i <= totalPages; i++) pages.push(i);
                } else {
                  pages.push(1);
                  if (currentPage > 3) pages.push('...');
                  for (
                    let i = Math.max(2, currentPage - 1);
                    i <= Math.min(totalPages - 1, currentPage + 1);
                    i++
                  ) {
                    pages.push(i);
                  }
                  if (currentPage < totalPages - 2) pages.push('...');
                  pages.push(totalPages);
                }
                return pages;
              };

              const btnBase =
                'w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

              return (
                <div className="flex items-center justify-between mt-6">
                  <p className="text-[13px] text-[#6b7280]">
                    {t('pagination.showing')}{' '}
                    <span className="font-medium text-[#1f2937]">
                      {startItem}–{endItem}
                    </span>{' '}
                    {t('pagination.of')}{' '}
                    <span className="font-medium text-[#1f2937]">
                      {contracts.length}
                    </span>{' '}
                    {t('pagination.results')}
                  </p>

                  <div className="flex items-center gap-1">
                    <button
                      className={`${btnBase} border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-[#56a09a] hover:text-[#56a09a]`}
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage((p) => p - 1)}
                      data-testid="dc-prev"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    {getPageNumbers().map((p, i) =>
                      p === '...' ? (
                        <span
                          key={`ellipsis-${i}`}
                          className="w-9 h-9 flex items-center justify-center text-[13px] text-[#6b7280]"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={p}
                          onClick={() => setCurrentPage(p)}
                          className={`${btnBase} ${
                            p === currentPage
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
                      disabled={currentPage === totalPages}
                      onClick={() => setCurrentPage((p) => p + 1)}
                      data-testid="dc-next"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })()}
        </>
      )}

      {addComponent && (
        <AddDataContract
          panelState={addComponent}
          closePanel={() => setAddComponent(false)}
        />
      )}
    </div>
  );
}
