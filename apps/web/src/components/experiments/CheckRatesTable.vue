<script setup lang="ts">
import { computed, ref } from 'vue';
import { Equal, TrendingDown, TrendingUp } from '@lucide/vue';
import type { Arm, CheckPassRate } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { points, taskSlug } from '@/lib/format';
import { cn } from '@/lib/utils';

const props = defineProps<{ checks: CheckPassRate[] }>();

const rate = (check: CheckPassRate, arm: Arm) =>
  check.counts[arm].runs ? check.counts[arm].passed / check.counts[arm].runs : null;

/** Checks whose pass rate moved most come first: they explain the verdict. */
const rows = computed(() =>
  props.checks
    .map((check) => {
      const baseline = rate(check, 'baseline');
      const candidate = rate(check, 'candidate');
      return {
        check,
        baseline,
        candidate,
        difference: baseline === null || candidate === null ? null : candidate - baseline,
      };
    })
    .sort((a, b) => Math.abs(b.difference ?? 0) - Math.abs(a.difference ?? 0)),
);

const arms: Arm[] = ['baseline', 'candidate'];

/** Checks that passed equally often in both configs explain nothing; they wait behind a toggle. */
const changed = computed(() => rows.value.filter((row) => row.difference !== 0));
const showAll = ref(false);
const shown = computed(() => (showAll.value ? rows.value : changed.value));
const hidden = computed(() => rows.value.length - shown.value.length);

const failures = (check: CheckPassRate) =>
  arms.reduce((sum, arm) => sum + check.counts[arm].runs - check.counts[arm].passed, 0);
</script>

<template>
  <section aria-labelledby="checks-heading" class="space-y-3">
    <div class="flex items-baseline justify-between gap-4">
      <h2 id="checks-heading" class="text-base">Checks</h2>
      <p class="text-xs text-muted-foreground">
        Share of judged runs in which each check passed, largest difference first. Select a check to
        see the runs where it failed.
      </p>
    </div>
    <div class="overflow-hidden rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Check</TableHead>
            <TableHead>Task</TableHead>
            <TableHead class="w-28">Type</TableHead>
            <TableHead v-for="arm in arms" :key="arm" class="w-44"
              ><ArmLabel :arm="arm"
            /></TableHead>
            <TableHead class="w-28 text-right">Difference</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody v-auto-animate>
          <TableRow v-for="row in shown" :key="`${row.check.taskId}|${row.check.checkId}`">
            <TableCell>
              <RouterLink
                v-if="failures(row.check) > 0"
                :to="{
                  query: {
                    tab: 'runs',
                    task: row.check.taskId,
                    check: row.check.checkId,
                    outcome: undefined,
                  },
                }"
                class="font-mono text-[13px] underline decoration-zinc-300 underline-offset-2 hover:decoration-foreground"
                :title="`Show the ${failures(row.check)} runs where ${row.check.checkId} failed`"
              >
                {{ row.check.checkId }}
              </RouterLink>
              <span v-else class="font-mono text-[13px]" title="Never failed">{{
                row.check.checkId
              }}</span>
              <span v-if="!row.check.required" class="ml-2 text-xs text-muted-foreground"
                >optional</span
              >
            </TableCell>
            <TableCell class="font-mono text-xs text-muted-foreground">{{
              taskSlug(row.check.taskId)
            }}</TableCell>
            <TableCell class="text-muted-foreground">{{ row.check.type }}</TableCell>
            <TableCell v-for="arm in arms" :key="arm" class="tabular-nums">
              {{ row.check.counts[arm].passed }}/{{ row.check.counts[arm].runs }}
            </TableCell>
            <!-- Like task changes, per-check changes rest on a few runs: only the icon is coloured. -->
            <TableCell class="text-right tabular-nums">
              <span
                :class="
                  cn(
                    'inline-flex items-center justify-end gap-1 font-medium',
                    !row.difference && 'text-muted-foreground',
                  )
                "
              >
                <TrendingUp
                  v-if="row.difference !== null && row.difference > 0"
                  class="size-3.5 text-success-foreground"
                  aria-hidden="true"
                />
                <TrendingDown
                  v-else-if="row.difference !== null && row.difference < 0"
                  class="size-3.5 text-danger-foreground"
                  aria-hidden="true"
                />
                <Equal v-else class="size-3.5" aria-hidden="true" />
                {{ points(row.difference) }}
              </span>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <p v-if="shown.length === 0" class="px-4 py-3 text-sm text-muted-foreground">
        No check passed more or less often in one config than the other.
      </p>
      <div v-if="hidden > 0 || showAll" class="border-t px-3 py-2">
        <Button variant="ghost" size="sm" class="text-muted-foreground" @click="showAll = !showAll">
          {{
            showAll
              ? 'Hide unchanged checks'
              : `Show ${hidden} unchanged ${hidden === 1 ? 'check' : 'checks'}`
          }}
        </Button>
      </div>
    </div>
  </section>
</template>
