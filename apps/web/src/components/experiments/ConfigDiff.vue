<script setup lang="ts">
import { agentDisplayName } from '@/lib/display-names';
import { computed } from 'vue';
import { ArrowRight } from '@lucide/vue';
import type { AgentConfigDefinition, CreateAgentConfig } from '@agent-evals/contracts';
import ArmLabel from '@/components/common/ArmLabel.vue';
import InfoTip from '@/components/common/InfoTip.vue';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { compareConfigs, isIdentifier } from '@/lib/config-diff';
import { cn } from '@/lib/utils';

const props = defineProps<{
  baseline: AgentConfigDefinition;
  candidate: CreateAgentConfig;
  /** `changes`: a compact list of what differs; `all`: every setting side by side. */
  mode?: 'changes' | 'all';
  /** Shown in `changes` mode when nothing differs; defaults to the A/A explanation. */
  emptyText?: string;
}>();

const rows = computed(() =>
  compareConfigs(props.baseline, props.candidate).filter(
    // The mock error rate only means something when a mock config is involved.
    (row) => row.field.key !== 'mockErrorRate' || row.baseline !== '—' || row.candidate !== '—',
  ),
);
const changes = computed(() => rows.value.filter((row) => row.changed));
</script>

<template>
  <div v-if="mode !== 'all'">
    <p v-if="changes.length === 0" class="text-sm text-pretty text-muted-foreground">
      {{
        emptyText ??
        'The two configs are identical, so this is an A/A check: any difference it finds is noise, and a sound setup reports none.'
      }}
    </p>
    <ul v-else class="space-y-2.5">
      <li v-for="row in changes" :key="row.field.key" class="text-sm">
        <span class="text-muted-foreground">{{ row.field.label }}</span>
        <span class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            :class="
              cn(
                'break-all text-muted-foreground',
                isIdentifier(row.field, row.baseline) && 'font-mono text-[13px]',
              )
            "
            >{{ row.baseline }}</span
          >
          <ArrowRight class="size-3.5 shrink-0 text-muted-foreground" aria-label="changed to" />
          <span
            :class="
              cn(
                'font-medium break-all text-foreground',
                isIdentifier(row.field, row.candidate) && 'font-mono text-[13px]',
              )
            "
            >{{ row.candidate }}</span
          >
        </span>
      </li>
    </ul>
    <p v-if="changes.length > 1" class="mt-3 text-xs text-pretty text-warning-foreground">
      {{ changes.length }} settings differ, so a difference can’t be pinned on any one of them.
    </p>
  </div>

  <div v-else class="overflow-hidden rounded-lg border bg-card">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead class="w-[28%]">Setting</TableHead>
          <TableHead
            ><ArmLabel arm="baseline" :name="agentDisplayName(baseline.id, baseline.name)"
          /></TableHead>
          <TableHead
            ><ArmLabel arm="candidate" :name="agentDisplayName(candidate.id ?? '', candidate.name)"
          /></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow
          v-for="row in rows"
          :key="row.field.key"
          :class="row.changed && 'bg-primary-soft/40'"
        >
          <TableCell class="font-medium">
            <span class="inline-flex items-center gap-1.5">
              {{ row.field.label }}
              <InfoTip :text="row.field.hint" :label="`About ${row.field.label}`" />
              <Badge
                v-if="row.changed"
                variant="secondary"
                class="ml-1 bg-primary-soft text-primary-strong"
                >Changed</Badge
              >
            </span>
          </TableCell>
          <TableCell
            :class="
              cn(
                'whitespace-normal',
                isIdentifier(row.field, row.baseline) && 'font-mono text-[13px]',
                !row.changed && 'text-muted-foreground',
              )
            "
          >
            {{ row.baseline }}
          </TableCell>
          <TableCell
            :class="
              cn(
                'whitespace-normal',
                isIdentifier(row.field, row.candidate) && 'font-mono text-[13px]',
                row.changed ? 'font-medium' : 'text-muted-foreground',
              )
            "
          >
            {{ row.candidate }}
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </div>
</template>
