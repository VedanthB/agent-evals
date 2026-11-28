/// <reference types="vite/client" />

import type { vAutoAnimate } from '@formkit/auto-animate/vue';

// Directives registered app-wide in src/main.ts, typed for templates.
declare module 'vue' {
  interface GlobalDirectives {
    vAutoAnimate: typeof vAutoAnimate;
  }
}
