import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import { ArrowRight, Loader2, Search, SearchX } from 'lucide-react';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { InlineLoader } from '@/common/components/ui/PageLoader';
import { useDebounce } from '@/common/hooks/use-debounce';
import type { SearchHit } from '../interface';
import { useSearchQuery } from '../search';
import { groupSearchHits, searchHitActions } from '../utils/grouping';
import { hitKey } from './hitTypes';
import SearchResultGroups, { optionId } from './SearchResultGroups';

/** The endpoint refuses shorter queries, so none is sent. */
export const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 250;

interface SearchPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  /** A discoverable hit was chosen; the caller opens the request flow. */
  onRequestAccess: (hit: SearchHit) => void;
}

const Key = ({ children }: { children: string }) => (
  <kbd className="inline-flex min-w-[20px] items-center justify-center rounded border border-gray-200 bg-gray-50 px-1 font-sans text-[10px] text-gray-500">
    {children}
  </kbd>
);

export default function SearchPalette({
  isOpen,
  onClose,
  onRequestAccess,
}: SearchPaletteProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const idPrefix = useId();
  // Modal's own first-focus runs before its portal content exists when it
  // opens from closed, so the input takes the focus itself: when it mounts
  // and whenever the palette reopens while still mounted.
  const inputRef = useRef<HTMLInputElement | null>(null);
  const focusInput = useCallback((input: HTMLInputElement | null) => {
    inputRef.current = input;
    input?.focus();
  }, []);
  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);
  const [query, setQuery] = useState('');
  const q = useDebounce(query, DEBOUNCE_MS).trim();
  const ready = q.length >= MIN_QUERY_LENGTH;
  // currentData is the answer to this very query; data would keep the
  // previous query's hits clickable while the next answer is on its way.
  const { currentData, isFetching, isError } = useSearchQuery(
    { q },
    { skip: !isOpen || !ready }
  );
  const groups = useMemo(
    () => (ready && currentData ? groupSearchHits(currentData.results) : []),
    [currentData, ready]
  );
  const hits = useMemo(() => groups.flatMap((group) => group.hits), [groups]);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  useEffect(() => {
    setActiveKey(hits.length ? hitKey(hits[0]) : null);
  }, [hits]);

  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);

  const activeHit = hits.find((hit) => hitKey(hit) === activeKey) ?? null;

  useEffect(() => {
    if (!activeHit) return;
    document
      .getElementById(optionId(idPrefix, activeHit))
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeHit, idPrefix]);

  const activate = (hit: SearchHit) => {
    const actions = searchHitActions(hit);
    if (actions.open) {
      onClose();
      router.push(actions.open);
    } else if (actions.requestAccess) {
      onClose();
      onRequestAccess(hit);
    }
  };

  const seeAll = () => {
    onClose();
    router.push({ pathname: '/search', query: { q } });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!hits.length) return;
      const current = hits.findIndex((hit) => hitKey(hit) === activeKey);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = (current + step + hits.length) % hits.length;
      setActiveKey(hitKey(hits[next]));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (activeHit) activate(activeHit);
    }
  };

  const total = ready && currentData ? currentData.total : 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      aria-label={t('topbar.search')}
      maxWidth="640px"
      height="min(560px, calc(100vh - 3rem))"
      customHeader={
        <div className="flex items-center gap-3 border-b border-gray-100 px-5 py-3">
          {isFetching ? (
            <Loader2
              className="h-5 w-5 flex-shrink-0 animate-spin text-gray-400"
              aria-hidden="true"
            />
          ) : (
            <Search
              className="h-5 w-5 flex-shrink-0 text-gray-400"
              aria-hidden="true"
            />
          )}
          <input
            ref={focusInput}
            type="text"
            role="combobox"
            aria-label={t('topbar.search')}
            aria-expanded={hits.length > 0}
            aria-controls={`${idPrefix}-listbox`}
            aria-activedescendant={
              activeHit ? optionId(idPrefix, activeHit) : undefined
            }
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            placeholder={t('topbar.searchPlaceholder')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            data-testid="global-search-input"
            className="h-10 min-w-0 flex-1 bg-transparent text-sm text-gray-900 placeholder-gray-400 outline-none"
          />
          <Key>esc</Key>
        </div>
      }
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <div className="hidden items-center gap-3 text-[11px] text-gray-500 sm:flex">
            <span className="flex items-center gap-1">
              <Key>↑</Key>
              <Key>↓</Key>
              {t('search.hints.navigate')}
            </span>
            <span className="flex items-center gap-1">
              <Key>↵</Key>
              {t('search.hints.open')}
            </span>
            <span className="flex items-center gap-1">
              <Key>esc</Key>
              {t('search.hints.close')}
            </span>
          </div>
          {total > 0 && (
            <Button
              variant="link"
              size="sm"
              icon={ArrowRight}
              iconPlacement="end"
              onClick={seeAll}
            >
              {t('search.seeAll', { count: total })}
            </Button>
          )}
        </div>
      }
    >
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
          variant="flat"
          icon={SearchX}
          title={t('search.noResults', { query: q })}
          description={t('search.noResultsDesc')}
        />
      ) : (
        <SearchResultGroups
          groups={groups}
          idPrefix={idPrefix}
          ariaLabel={t('search.results')}
          activeKey={activeKey}
          onActivate={activate}
          onPointer={setActiveKey}
        />
      )}
    </Modal>
  );
}
