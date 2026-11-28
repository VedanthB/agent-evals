<script setup lang="ts">
import { computed, ref } from 'vue';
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
const shown = computed(() =>
  showAll.value || changed.value.length === 0 ? rows.value : changed.value,
);
const hidden = computed(() => rows.value.length - shown.value.length);
</script>

<template>
  <section aria-labelledby="checks-heading" class="space-y-3">
    <div class="flex items-baseline justify-between gap-4">
      <h2 id="checks-heading" class="text-base">Checks</h2>
      <p class="text-xs text-muted-foreground">
        Share of judged runs in which each check passed, largest change first. Select a check to see
        the runs where it failed.
      </p>
    </div>
    <div class="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Check</TableHead>
            <TableHead>Task</TableHead>
            <TableHead class="w-28">Type</TableHead>
            <TableHead v-for="arm in arms" :key="arm" class="w-44"
              ><ArmLabel :arm="arm"
            /></TableHead>
            <TableHead class="w-28 text-right">Change</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="row in shown" :key="`${row.check.taskId}|${row.check.checkId}`">
            <TableCell>
              <RouterLink
                :to="{
                  query: {
                    tab: 'runs',
                    task: row.check.taskId,
                    check: row.check.checkId,
                    outcome: undefined,
                  },
                }"
                class="font-mono text-[13px] hover:underline"
                :title="`Runs where ${row.check.checkId} failed`"
              >
                {{ row.check.checkId }}
              </RouterLink>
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
            <TableCell
              :class="
                cn(
                  'text-right font-medium tabular-nums',
                  row.difference !== null && row.difference > 0 && 'text-success-foreground',
                  row.difference !== null && row.difference < 0 && 'text-danger-foreground',
                  (row.difference === null || row.difference === 0) && 'text-muted-foreground',
                )
              "
            >
              {{ points(row.difference) }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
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
