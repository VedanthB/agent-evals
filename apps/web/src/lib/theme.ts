import { createSharedComposable, useColorMode } from '@vueuse/core';

/** Shared with the boot script in index.html, which applies the theme before first paint. */
export const THEME_STORAGE_KEY = 'agent-evals:theme';

/**
 * Light, dark, or the system's setting (the default). The `dark` class on <html> switches the
 * tokens in globals.css; `store` is the choice ('auto' for system), `state` what is showing.
 */
export const useTheme = createSharedComposable(() =>
  useColorMode({ storageKey: THEME_STORAGE_KEY, initialValue: 'auto', disableTransition: true }),
);
