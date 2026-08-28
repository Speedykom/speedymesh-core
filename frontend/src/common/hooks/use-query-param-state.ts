import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';

/**
 * Syncs a piece of state with a single URL query param. Reads the param on
 * mount to initialise state (falling back to `defaultValue` when the param
 * is missing or not one of `allowedValues`), and pushes state changes back
 * into the URL via shallow routing so the view is shareable and back/forward
 * work. Unrelated query params are preserved.
 */
export function useQueryParamState<T extends string>(
  key: string,
  allowedValues: readonly T[],
  defaultValue: T
): [T, (value: T) => void] {
  const router = useRouter();
  const [value, setValueState] = useState<T>(defaultValue);
  const initialised = useRef(false);

  useEffect(() => {
    if (!router.isReady || initialised.current) return;
    initialised.current = true;

    const raw = router.query[key];
    const candidate = Array.isArray(raw) ? raw[0] : raw;
    if (candidate && (allowedValues as readonly string[]).includes(candidate)) {
      setValueState(candidate as T);
    }
    // allowedValues/defaultValue are expected to be stable per call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query, key]);

  const setValue = (next: T) => {
    setValueState(next);
    if (!router.isReady) return;

    const nextQuery = { ...router.query, [key]: next };
    if (next === defaultValue) {
      delete nextQuery[key];
    }
    router.push({ pathname: router.pathname, query: nextQuery }, undefined, {
      shallow: true,
    });
  };

  return [value, setValue];
}
