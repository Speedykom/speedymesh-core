import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';
import type { SearchHit } from '../interface';
import SearchPalette from './SearchPalette';

/** The top bar's search trigger: a click or Cmd+K / Ctrl+K opens the palette. */
export default function GlobalSearch() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [requestHit, setRequestHit] = useState<SearchHit | null>(null);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();
        setOpen((isOpen) => !isOpen);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <Button
        variant="ghost"
        size="lg"
        icon={Search}
        onClick={() => setOpen(true)}
        aria-label={t('topbar.search')}
        title={t('topbar.searchShortcut')}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="global-search-trigger"
        className={open ? 'bg-primary/10 text-primary' : undefined}
      />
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
