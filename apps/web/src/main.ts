import './styles/globals.css';

import { createApp } from 'vue';
import { createVAutoAnimate } from '@formkit/auto-animate/vue';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';

import App from './App.vue';
import router from './router';
import { ApiError } from './lib/api';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
      // Retrying a 404 or a validation error only delays the message the user needs.
      retry: (failures, error) =>
        !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failures < 2,
    },
  },
});

createApp(App)
  .use(router)
  .use(VueQueryPlugin, { queryClient })
  // `v-auto-animate` on a list or table body: rows ease in, out and into place as filters
  // change, instead of jumping. It respects the reduced-motion setting by default.
  .directive('auto-animate', createVAutoAnimate({ duration: 180, easing: 'ease-out' }))
  .mount('#app');
