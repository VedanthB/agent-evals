<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { FlaskConical, Library, SlidersHorizontal } from '@lucide/vue';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar';
import { useConfigs, useExperiments, useSuites } from '@/lib/queries';
import BrandMark from './BrandMark.vue';
import SystemStatus from './SystemStatus.vue';

const route = useRoute();
const experiments = useExperiments();
const configs = useConfigs();
const suites = useSuites();

const running = computed(
  () =>
    experiments.data.value?.filter((e) => e.status === 'running' || e.status === 'queued').length ??
    0,
);

const items = computed(() => [
  {
    to: '/experiments',
    label: 'Experiments',
    icon: FlaskConical,
    count: experiments.data.value?.length,
    running: running.value,
  },
  {
    to: '/configs',
    label: 'Configs',
    icon: SlidersHorizontal,
    count: configs.data.value?.length,
    running: 0,
  },
  { to: '/suites', label: 'Suites', icon: Library, count: suites.data.value?.length, running: 0 },
]);

const isActive = (to: string) =>
  route.path === to ||
  route.path.startsWith(`${to}/`) ||
  (to === '/experiments' && route.path.startsWith('/runs/'));
</script>

<template>
  <Sidebar collapsible="icon" role="navigation" aria-label="Main">
    <SidebarHeader class="h-14 justify-center border-b border-sidebar-border px-3">
      <RouterLink
        to="/experiments"
        class="flex items-center gap-2.5 rounded-md outline-offset-2 group-data-[collapsible=icon]:justify-center"
      >
        <BrandMark class="size-7 shrink-0" />
        <span class="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:hidden">
          <span class="text-sm font-semibold">Agent Evals</span>
          <span class="text-xs text-muted-foreground">for Hermes Agent</span>
        </span>
      </RouterLink>
    </SidebarHeader>

    <SidebarContent>
      <SidebarGroup class="pt-3">
        <SidebarMenu>
          <SidebarMenuItem v-for="item in items" :key="item.to">
            <SidebarMenuButton as-child :is-active="isActive(item.to)" :tooltip="item.label">
              <RouterLink :to="item.to">
                <component :is="item.icon" />
                <span>{{ item.label }}</span>
              </RouterLink>
            </SidebarMenuButton>
            <SidebarMenuBadge
              v-if="item.count !== undefined"
              class="gap-1.5 text-muted-foreground tabular-nums"
            >
              <span
                v-if="item.running > 0"
                class="size-1.5 rounded-full bg-primary motion-safe:animate-pulse"
                :title="`${item.running} running`"
              />
              <span class="sr-only" v-if="item.running > 0">{{ item.running }} running,</span>
              {{ item.count }}
            </SidebarMenuBadge>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
    </SidebarContent>

    <SidebarFooter class="border-t border-sidebar-border">
      <SystemStatus />
    </SidebarFooter>
    <SidebarRail />
  </Sidebar>
</template>
