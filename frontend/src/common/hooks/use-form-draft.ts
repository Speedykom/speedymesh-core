import { useCallback } from 'react';

const DRAFT_KEY_PREFIX = 'formDraft:';

export function useFormDraft<T>(draftKey: string) {
  const storageKey = `${DRAFT_KEY_PREFIX}${draftKey}`;

  const loadDraft = useCallback((): T | null => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }, [storageKey]);

  const saveDraft = useCallback(
    (data: T): void => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(data));
      } catch {
        // best-effort — storage may be full or unavailable (private browsing)
      }
    },
    [storageKey]
  );

  const clearDraft = useCallback((): void => {
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  }, [storageKey]);

  return { loadDraft, saveDraft, clearDraft };
}
