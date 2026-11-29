<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { motion } from 'motion-v';
import { FlaskConical, LayoutDashboard, ListChecks, Plus, SlidersHorizontal } from '@lucide/vue';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar';
import { usePaidStudy } from '@/lib/paid-study';
import { useTaskIndex } from '@/lib/queries';
import { isWorkspaceSuite } from '@/lib/workspace-visibility';
import { spring } from '@/lib/motion';
import BrandMark from './BrandMark.vue';
import SystemStatus from './SystemStatus.vue';

const route = useRoute();
const { experiments, configs, activeExperiments, paidHistory } = usePaidStudy();
const taskIndex = useTaskIndex();

interface NavItem {
  to: string;
  label: string;
  icon: typeof FlaskConical;
  count?: number;
  running?: number;
}

const groups = computed<{ label: string; items: NavItem[] }[]>(() => [
  {
    label: 'Evaluate',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard },
      {
        to: '/experiments',
        label: 'Experiments',
        icon: FlaskConical,
        count: experiments.data.value
          ? paidHistory.value.length + activeExperiments.value.length
          : undefined,
        running: activeExperiments.value.length,
      },
    ],
  },
  {
    label: 'Define',
    items: [
      {
        to: '/configs',
        label: 'Agents',
        icon: SlidersHorizontal,
        count: configs.data.value?.filter((config) => config.definition.model.provider !== 'mock')
          .length,
      },
      {
        to: '/suites',
        label: 'Tasks',
        icon: ListChecks,
        count: taskIndex.data.value?.filter((task) => isWorkspaceSuite(task.suiteId)).length,
      },
    ],
  },
]);

const isActive = (to: string) => {
  if (to === '/') return route.path === '/';
  if (to === '/experiments')
    return route.path.startsWith('/experiments') || route.path.startsWith('/runs/');
  return route.path === to || route.path.startsWith(`${to}/`);
};
</script>

<template>
  <Sidebar collapsible="icon" role="navigation" aria-label="Main">
    <SidebarHeader class="h-14 justify-center border-b border-sidebar-border px-3">
      <RouterLink
        to="/"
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
          <SidebarMenuItem>
            <SidebarMenuButton
              as-child
              variant="outline"
              tooltip="Plan experiment"
              class="font-medium"
            >
              <RouterLink to="/experiments/new">
                <Plus class="text-primary-strong" />
                <span>Plan experiment</span>
              </RouterLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>

      <SidebarGroup v-for="group in groups" :key="group.label" class="py-1">
        <SidebarGroupLabel>{{ group.label }}</SidebarGroupLabel>
        <SidebarMenu>
          <SidebarMenuItem v-for="item in group.items" :key="item.to">
            <!-- The active background is one shared element that slides between items. -->
            <motion.span
              v-if="isActive(item.to)"
              layout-id="sidebar-active"
              class="absolute inset-0 rounded-md bg-sidebar-accent"
              :transition="spring"
            />
            <SidebarMenuButton
              as-child
              :is-active="isActive(item.to)"
              :tooltip="item.label"
              class="relative data-active:bg-transparent"
            >
              <RouterLink :to="item.to">
                <component
                  :is="item.icon"
                  :class="isActive(item.to) ? 'text-primary-strong' : 'text-muted-foreground'"
                />
                <span>{{ item.label }}</span>
              </RouterLink>
            </SidebarMenuButton>
            <SidebarMenuBadge
              v-if="item.count !== undefined"
              class="gap-1.5 text-muted-foreground tabular-nums"
            >
              <span
                v-if="item.running"
                class="size-1.5 rounded-full bg-primary motion-safe:animate-pulse"
                aria-hidden="true"
              />
              <span v-if="item.running" class="sr-only">{{ item.running }} in progress,</span>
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
