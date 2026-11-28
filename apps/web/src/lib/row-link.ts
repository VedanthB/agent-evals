import { useRouter } from 'vue-router';

/**
 * Click handler for table rows that lead somewhere: a click anywhere on the row opens `to`.
 * Clicks on a control inside the row, and modified or middle clicks (new tab, new window),
 * are left to the browser. Each row still holds a real link for keyboard and screen readers.
 */
export function useRowLink() {
  const router = useRouter();
  return (event: MouseEvent, to: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    if ((event.target as HTMLElement).closest('a, button, input, select, textarea, label')) return;
    void router.push(to);
  };
}
