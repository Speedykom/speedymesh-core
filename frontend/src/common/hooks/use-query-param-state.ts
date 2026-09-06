import { useRouter } from 'next/router';

/**
 * Syncs a piece of state with a single URL query param. The query param is
 * the source of truth: state is derived from it on every render (falling
 * back to `defaultValue` when the param is missing or not one of
 * `allowedValues`), so browser Back/Forward navigation is reflected
 * immediately. Updates are pushed back into the URL via shallow routing so
 * the view is shareable. Unrelated query params are preserved.
 */
export function useQueryParamState<T extends string>(
  key: string,
  allowedValues: readonly T[],
  defaultValue: T
): [T, (value: T) => void] {
  const router = useRouter();

  const raw = router.query[key];
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  const value =
    candidate && (allowedValues as readonly string[]).includes(candidate)
      ? (candidate as T)
      : defaultValue;

  const setValue = (next: T) => {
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
