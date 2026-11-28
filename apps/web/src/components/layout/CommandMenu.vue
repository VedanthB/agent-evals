<script setup lang="ts">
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
import { useConfigs, useExperiments, useTaskIndex } from '@/lib/queries';
import { newConfigPath } from '@/lib/samples';

/** ⌘K / Ctrl+K: jump to any page, experiment, config or task by typing part of its name. */
const router = useRouter();
const experiments = useExperiments();
const configs = useConfigs();
const tasks = useTaskIndex();

onKeyStroke('k', (event) => {
  if (!(event.metaKey || event.ctrlKey)) return;
  event.preventDefault();
  commandMenuOpen.value = !commandMenuOpen.value;
});

const pages: { label: string; to: string; icon: LucideIcon }[] = [
  { label: 'Overview', to: '/', icon: LayoutDashboard },
  { label: 'Experiments', to: '/experiments', icon: FlaskConical },
  { label: 'Configs', to: '/configs', icon: SlidersHorizontal },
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
    description="Go to a page, experiment, config or task"
  >
    <CommandInput placeholder="Search experiments, configs, tasks…" />
    <CommandList class="max-h-[min(28rem,60vh)]">
      <CommandEmpty>Nothing matches.</CommandEmpty>
      <CommandGroup heading="Actions">
        <CommandItem value="new experiment" @select="go('/experiments/new')">
          <Plus /> New experiment
        </CommandItem>
        <CommandItem value="new config" @select="go(newConfigPath)">
          <Plus /> New config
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
      <CommandGroup v-if="experiments.data.value?.length" heading="Experiments">
        <CommandItem
          v-for="experiment in experiments.data.value"
          :key="experiment.id"
          :value="`experiment ${experiment.name} ${experiment.id}`"
          @select="go(`/experiments/${experiment.id}`)"
        >
          <FlaskConical /> <span class="truncate">{{ experiment.name }}</span>
        </CommandItem>
      </CommandGroup>
      <CommandGroup v-if="configs.data.value?.length" heading="Configs">
        <CommandItem
          v-for="config in configs.data.value"
          :key="config.id"
          :value="`config ${config.name} ${config.id}`"
          @select="go(`/configs/${config.id}`)"
        >
          <SlidersHorizontal /> <span class="truncate">{{ config.name }}</span>
          <span class="ml-auto font-mono text-xs text-muted-foreground">{{ config.id }}</span>
        </CommandItem>
      </CommandGroup>
      <CommandGroup v-if="tasks.data.value?.length" heading="Tasks">
        <CommandItem
          v-for="task in tasks.data.value"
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
