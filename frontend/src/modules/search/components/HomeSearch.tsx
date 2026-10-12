import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { usePermission } from '@/common/hooks/use-permission';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';
import type { SearchHit } from '../interface';
import SearchPalette from './SearchPalette';

/**
 * The home dashboard's search field: it opens the same palette as the top
 * bar. Shown only to a caller the endpoint would answer; the endpoint still
 * decides what each hit reveals. Cmd+K stays with the top bar's trigger.
 */
export default function HomeSearch() {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  const [open, setOpen] = useState(false);
  const [requestHit, setRequestHit] = useState<SearchHit | null>(null);
  const close = useCallback(() => setOpen(false), []);

  if (!hasPermission('data-product:read')) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('search.home.label')}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="group mt-6 flex h-14 w-full items-center gap-3 rounded-[14px] border border-tremor-border bg-white px-5 text-left shadow-sm transition-colors hover:border-primary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
      >
        <Search
          className="h-5 w-5 flex-shrink-0 text-gray-400 transition-colors group-hover:text-primary"
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate text-[15px] text-gray-400">
          {t('topbar.searchPlaceholder')}
        </span>
        <kbd className="hidden flex-shrink-0 items-center rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 font-sans text-[11px] text-gray-500 sm:inline-flex">
          {t('search.home.shortcut')}
        </kbd>
      </button>
      <SearchPalette
        isOpen={open}
        onClose={close}
        onRequestAccess={setRequestHit}
      />
      {requestHit && (
        <RequestAccessModal
          product={requestHit}
          onClose={() => setRequestHit(null)}
        />
      )}
    </>
  );
}
