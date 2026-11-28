/**
 * View state kept in the URL query (tabs, filters), so a view can be linked to, shared and
 * restored on reload. The default value is left out of the URL.
 */
import { computed, type WritableComputedRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';

export function useQueryParam<T extends string>(
  key: string,
  fallback: T,
  allowed?: readonly T[],
): WritableComputedRef<T> {
  const route = useRoute();
  const router = useRouter();
  return computed<T>({
    get: () => {
      const value = route.query[key];
      return typeof value === 'string' && (!allowed || allowed.includes(value as T))
        ? (value as T)
        : fallback;
    },
    set: (value) => {
      void router.replace({
        query: { ...route.query, [key]: value === fallback || value === '' ? undefined : value },
      });
    },
  });
}
