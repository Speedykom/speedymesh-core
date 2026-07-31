import React from 'react';
import { useTranslation } from 'react-i18next';

export const DEFAULT_PAGE_SIZE = 10;
export const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
export type PaginationVariant = 'numbered' | 'simple';

export type PaginationProps = {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  pageSizeOptions?: number[];
  onPageSizeChange?: (pageSize: number) => void;
  variant?: PaginationVariant;
  showSummary?: boolean;
  isLoading?: boolean;
  maxPageButtons?: number;
  className?: string;
};

function getPageNumbers(
  ge: number,
totalPages: number,
  xPageButtons: number
): (number | '...')[] {
if (totalPages <= maxPageButtons) {
    rn Array.from({ length: totalPages }, (_, i) => i + 1);
  
const pages: (number | '...')[] = [1];
   (page > 3) pages.push('...');
const start = Math.max(2, page - 1);
  nst end = Math.min(totalPages - 1, page + 1);
for (let i = start; i <= end; i++) pages.push(i);
   (page < totalPages - 2) pages.push('...');
pages.push(totalPages);
  turn pages;
}

export defualt function Pagination({
    currentPage,
    totalItems,
    pageSize,
    onPageChange,
    pageSizeOptions,
    onPageSizeChange,
    variant = 'numbered',
    showSummary = true,
    isLoading = false,
    maxPageButtons = 7,
    className = '',
    }: PaginationProps) {
        const { t } = useTranslation();

        const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
        const isFirstPage = currentPage <= 1;
        const isLastPage = currentPage >= totalPages;
        const disabled = isLoading || totalItems === 0;

        if (totalItems === 0) return null;

        const start = (currentPage - 1) * pageSize + 1;
        const end = Math.min(currentPage * pageSize, totalItems);

        const goTo = (page: number) => {
            const clamped = Math.min(Math.max(1, page), totalPages);
            if (clamped !== currentPage) onPageChange(clamped);
        };

        const btnBase =
        'w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed';
  const btnIdle =
    'border border-gray-200 bg-white text-gray-500 hover:border-primary hover:text-primary';
  const btnActive = 'bg-primary text-white border border-primary';

  const summary = showSummary && (
    <p className="text-[13px] text-gray-500">
      {t('pagination.showing')}{' '}
      <span className="font-medium text-gray-800">
        {start}–{end}
      </span>{' '}
      {t('pagination.of')}{' '}
      <span className="font-medium text-gray-800">{totalItems}</span>{' '}
      {t('pagination.results')}
    </p>
  );

  const pageSizeSelector = pageSizeOptions && onPageSizeChange && (
    <select
      className="h-9 rounded-[8px] border border-gray-200 bg-white text-[13px] text-gray-600 px-2 disabled:opacity-40 disabled:cursor-not-allowed"
      value={pageSize}
      disabled={disabled}
      onChange={(e) => onPageSizeChange(Number(e.target.value))}
      aria-label={t('pagination.itemsPerPage', 'Items per page')}
    >
      {pageSizeOptions.map((size) => (
        <option key={size} value={size}>
          {size}
        </option>
      ))}
    </select>
  );

  const prevButton = (
    <button
      type="button"
      className={`${btnBase} ${btnIdle}`}
      disabled={disabled || isFirstPage}
      onClick={() => goTo(currentPage - 1)}
      aria-label={t('pagination.prev')}
    >
      &larr;
    </button>
  );

  const nextButton = (
    <button
      type="button"
      className={`${btnBase} ${btnIdle}`}
      disabled={disabled || isLastPage}
      onClick={() => goTo(currentPage + 1)}
      aria-label={t('pagination.next')}
    >
      &rarr;
    </button>
  );

  const numberedControls = (
    <div className="hidden sm:flex items-center gap-1">
      {prevButton}
      {getPageNumbers(currentPage, totalPages, maxPageButtons).map(
        (p, i) =>
          p === '...' ? (
            <span
              key={`ellipsis-${i}`}
              className="w-9 h-9 flex items-center justify-center text-[13px] text-gray-400"
            >
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              className={`${btnBase} ${p === currentPage ? btnActive : btnIdle}`}
              disabled={disabled}
              onClick={() => goTo(p)}
              aria-current={p === currentPage ? 'page' : undefined}
            >
              {p}
            </button>
          )
      )}
      {nextButton}
    </div>
  );

  const simpleControls = (
    <div className="flex items-center gap-3">
      {prevButton}
      <span className="text-[13px] text-gray-600 whitespace-nowrap">
        {t('pagination.page')} {currentPage} {t('pagination.of')} {totalPages}
      </span>
      {nextButton}
    </div>
  );

  const mobileControls = (
    <div className="flex sm:hidden items-center gap-3">
      {prevButton}
      <span className="text-[13px] text-gray-600 whitespace-nowrap">
        {currentPage} / {totalPages}
      </span>
      {nextButton}
    </div>
  );

  return (
    <div
      className={`flex flex-col sm:flex-row items-center justify-between gap-3 ${className}`}
    >
      {summary}
      <div className="flex items-center gap-3">
        {pageSizeSelector}
        {variant === 'numbered' ? (
          <>
            {numberedControls}
            {mobileControls}
          </>
        ) : (
          simpleControls
        )}
      </div>
    </div>
  );
}
