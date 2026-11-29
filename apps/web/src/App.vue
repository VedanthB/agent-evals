<script setup lang="ts">
import { computed } from 'vue';
import { useMediaQuery } from '@vueuse/core';
import { MotionConfig } from 'motion-v';
import AppSidebar from '@/components/layout/AppSidebar.vue';
import CommandMenu from '@/components/layout/CommandMenu.vue';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { Toaster } from '@/components/ui/sonner';
import 'vue-sonner/style.css';
import { ease } from '@/lib/motion';
import { useTheme } from '@/lib/theme';

// Below 1280px the sidebar starts collapsed to icons, leaving the width to tables.
const wide = useMediaQuery('(min-width: 1280px)').value;
// The toaster follows what is showing: the chosen theme, or the system's under System.
const { state } = useTheme();
const toasterTheme = computed(() => (state.value === 'dark' ? 'dark' : 'light'));
</script>

<template>
  <!-- One motion policy for the app: short ease-out moves, none for reduced-motion users. -->
  <MotionConfig reduced-motion="user" :transition="ease">
    <a
      href="#content"
      class="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium shadow-md focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
    >
      Skip to content
    </a>
    <SidebarProvider :default-open="wide">
      <AppSidebar />
      <SidebarInset id="content" tabindex="-1" class="min-w-0 bg-canvas outline-none">
        <RouterView v-slot="{ Component, route }">
          <component
            :is="Component"
            :key="route.name === 'experiment-new' ? route.fullPath : undefined"
          />
        </RouterView>
      </SidebarInset>
      <CommandMenu />
      <Toaster position="bottom-right" :theme="toasterTheme" />
    </SidebarProvider>
  </MotionConfig>
</template>
