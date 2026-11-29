<script setup lang="ts">
import { agentDisplayName } from '@/lib/display-names';
import { useRouter } from 'vue-router';
import { onKeyStroke } from '@vueuse/core';
import {
  FlaskConical,
  LayoutDashboard,
  ListChecks,
  Plus,
  SlidersHorizontal,
  type LucideIcon,
} from '@lucide/vue';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { commandMenuOpen } from '@/lib/command-menu';
import { taskPath } from '@/lib/paths';
import { registeredStudy, sortStudy, usePaidStudy } from '@/lib/paid-study';
import { useTaskCatalog } from '@/components/tasks/task-catalog';
import { computed } from 'vue';

/** ⌘K / Ctrl+K: jump to any page, experiment, agent or task by typing part of its name. */
const router = useRouter();
const { activeExperiments, paidHistory, paidConfigs } = usePaidStudy();
const tasks = useTaskCatalog({ includeHistory: commandMenuOpen }).tasks;
const experiments = computed(() => [...activeExperiments.value, ...sortStudy(paidHistory.value)]);

onKeyStroke('k', (event) => {
  if (!(event.metaKey || event.ctrlKey)) return;
  event.preventDefault();
  commandMenuOpen.value = !commandMenuOpen.value;
});

const pages: { label: string; to: string; icon: LucideIcon }[] = [
  { label: 'Overview', to: '/', icon: LayoutDashboard },
  { label: 'Experiments', to: '/experiments', icon: FlaskConical },
  { label: 'Agents', to: '/configs', icon: SlidersHorizontal },
  { label: 'Tasks', to: '/suites', icon: ListChecks },
];

function go(to: string) {
  commandMenuOpen.value = false;
  void router.push(to);
}
</script>

<template>
  <CommandDialog
    v-model:open="commandMenuOpen"
    class="top-[18vh] sm:max-w-xl"
    title="Search"
    description="Go to a page, experiment, agent or task"
  >
    <CommandInput placeholder="Search experiments, agents, tasks…" />
    <CommandList class="max-h-[min(28rem,60vh)]">
      <CommandEmpty>Nothing matches.</CommandEmpty>
      <CommandGroup heading="Actions">
        <CommandItem value="new experiment" @select="go('/experiments/new')">
          <Plus /> Plan experiment
        </CommandItem>
        <CommandItem value="new config" @select="go('/configs/new')">
          <Plus /> New agent setup
        </CommandItem>
        <CommandItem value="create suite" @select="go('/suites/create/suite')">
          <Plus /> Create suite
        </CommandItem>
        <CommandItem value="add task" @select="go('/suites/new-task')">
          <Plus /> Add task
        </CommandItem>
      </CommandGroup>
      <CommandGroup heading="Pages">
        <CommandItem
          v-for="page in pages"
          :key="page.to"
          :value="`page ${page.label}`"
          @select="go(page.to)"
        >
          <component :is="page.icon" /> {{ page.label }}
        </CommandItem>
      </CommandGroup>
      <CommandSeparator />
      <CommandGroup v-if="experiments.length" heading="Experiments">
        <CommandItem
          v-for="experiment in experiments"
          :key="experiment.id"
          :value="`experiment ${experiment.name} ${experiment.id}`"
          @select="go(`/experiments/${experiment.id}`)"
        >
          <FlaskConical />
          <span class="truncate">{{
            registeredStudy(experiment.id)?.title ?? experiment.name
          }}</span>
        </CommandItem>
      </CommandGroup>
      <CommandGroup v-if="paidConfigs.length" heading="Agents">
        <CommandItem
          v-for="config in paidConfigs"
          :key="config.id"
          :value="`config ${agentDisplayName(config.id, config.name)} ${config.id}`"
          @select="go(`/configs/${config.id}`)"
        >
          <SlidersHorizontal />
          <span class="truncate">{{ agentDisplayName(config.id, config.name) }}</span>
          <span class="ml-auto font-mono text-xs text-muted-foreground">{{ config.id }}</span>
        </CommandItem>
      </CommandGroup>
      <CommandGroup v-if="tasks.length" heading="Tasks">
        <CommandItem
          v-for="task in tasks"
          :key="task.id"
          :value="`task ${task.title} ${task.id} ${task.tags.join(' ')}`"
          @select="go(taskPath(task.id))"
        >
          <ListChecks /> <span class="truncate">{{ task.title }}</span>
          <span class="ml-auto shrink-0 text-xs text-muted-foreground">{{ task.suiteName }}</span>
        </CommandItem>
      </CommandGroup>
    </CommandList>
  </CommandDialog>
</template>
