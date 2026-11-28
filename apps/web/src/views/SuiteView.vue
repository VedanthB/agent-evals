<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { FlaskConical } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import TableSkeleton from '@/components/common/TableSkeleton.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSuite } from '@/lib/queries';

const props = defineProps<{ id: string }>();
const router = useRouter();
const suite = useSuite(() => props.id);

const scenario = computed(() => suite.data.value?.definition.scenario);
const checkSummary = (checks: { required: boolean }[]) => {
  const required = checks.filter((check) => check.required).length;
  const optional = checks.length - required;
  return optional ? `${required} required · ${optional} optional` : `${required} required`;
};

function open(event: MouseEvent, slug: string) {
  if ((event.target as HTMLElement).closest('a') || event.metaKey || event.ctrlKey) return;
  void router.push(`/suites/${props.id}/tasks/${slug}`);
}
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Suites', to: '/suites' }, { label: suite.data.value?.name ?? id }]"
    :title="suite.data.value?.name"
    :description="suite.data.value?.description"
    :loading="suite.isPending.value"
  >
    <template v-if="suite.data.value" #meta>
      <span class="font-mono text-[13px]">{{ suite.data.value.id }}</span>
      <span class="tabular-nums">{{ suite.data.value.tasks.length }} tasks</span>
      <span class="tabular-nums">
        Up to {{ suite.data.value.definition.defaults.maxTurns }} turns and
        {{ suite.data.value.definition.defaults.timeoutSeconds }} s per task by default
      </span>
    </template>
    <template v-if="suite.data.value" #actions>
      <Button as-child>
        <RouterLink :to="`/experiments/new?suite=${id}`"
          ><FlaskConical /> New experiment on this suite</RouterLink
        >
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="suite.isError.value"
      what="this suite"
      :error="suite.error.value"
      @retry="suite.refetch()"
    />
    <TableSkeleton v-else-if="suite.isPending.value" :columns="4" />
    <template v-else-if="suite.data.value">
      <section
        v-if="scenario && (scenario.memory.length || scenario.userProfile.length)"
        aria-labelledby="scenario-heading"
        class="space-y-3"
      >
        <div>
          <h2 id="scenario-heading" class="text-base">Scenario memory</h2>
          <p class="mt-1 max-w-[70ch] text-sm text-pretty text-muted-foreground">
            Facts about the client that configs with memory turned on find in Hermes’s memory files.
            Configs without memory have to work without them.
          </p>
        </div>
        <div class="grid gap-4 lg:grid-cols-2">
          <div v-if="scenario.memory.length" class="rounded-lg border bg-card">
            <p class="border-b px-4 py-2.5 text-xs font-medium text-muted-foreground">
              MEMORY.md · {{ scenario.memory.length }} entries
            </p>
            <ul class="divide-y text-sm">
              <li
                v-for="(entry, index) in scenario.memory"
                :key="index"
                class="px-4 py-2.5 text-pretty"
              >
                {{ entry }}
              </li>
            </ul>
          </div>
          <div v-if="scenario.userProfile.length" class="rounded-lg border bg-card">
            <p class="border-b px-4 py-2.5 text-xs font-medium text-muted-foreground">
              USER.md · {{ scenario.userProfile.length }} entries
            </p>
            <ul class="divide-y text-sm">
              <li
                v-for="(entry, index) in scenario.userProfile"
                :key="index"
                class="px-4 py-2.5 text-pretty"
              >
                {{ entry }}
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="tasks-heading" class="space-y-3">
        <h2 id="tasks-heading" class="text-base">Tasks</h2>
        <div class="overflow-hidden rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead class="w-[34%]">Task</TableHead>
                <TableHead>What it measures</TableHead>
                <TableHead class="w-48">Checks</TableHead>
                <TableHead class="w-24 text-right">Turn limit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow
                v-for="task in suite.data.value.tasks"
                :key="task.id"
                class="cursor-pointer"
                @click="open($event, task.slug)"
              >
                <TableCell class="max-w-0 whitespace-normal">
                  <RouterLink
                    :to="`/suites/${id}/tasks/${task.slug}`"
                    class="font-medium hover:underline"
                    >{{ task.title }}</RouterLink
                  >
                  <div class="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                    <span class="font-mono">{{ task.slug }}</span>
                    <span v-if="task.tags.length">{{ task.tags.join(' · ') }}</span>
                  </div>
                </TableCell>
                <TableCell class="whitespace-normal text-muted-foreground">
                  <p class="line-clamp-2 text-pretty" :title="task.definition.notes">
                    {{ task.definition.notes ?? '—' }}
                  </p>
                </TableCell>
                <TableCell class="text-muted-foreground tabular-nums">{{
                  checkSummary(task.definition.checks)
                }}</TableCell>
                <TableCell class="text-right tabular-nums">
                  {{
                    task.definition.limits.maxTurns ?? suite.data.value.definition.defaults.maxTurns
                  }}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </section>
    </template>
  </PageBody>
</template>
