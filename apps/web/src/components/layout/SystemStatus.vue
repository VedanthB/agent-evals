<script setup lang="ts">
import { computed, ref } from 'vue';
import type { HealthInfo } from '@agent-evals/contracts';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useHealth } from '@/lib/queries';
import { cn } from '@/lib/utils';

type Tone = 'ok' | 'warn' | 'off' | 'down';

const health = useHealth();

/** The paid providers whose key is set, by display name. */
const keyedProviders = (data: HealthInfo): string[] => [
  ...(data.providers.anthropic ? ['Anthropic'] : []),
  ...(data.providers.openrouter ? ['OpenRouter'] : []),
];

function keysHint(names: string[]): string {
  return names.length > 1
    ? `The ${names.join(' and ')} keys are set, so configs that use them can run.`
    : `The ${names[0]} key is set, so configs that use it can run.`;
}

const rows = computed<{ label: string; value: string; tone: Tone; hint: string }[]>(() => {
  const data = health.data.value;
  if (health.isError.value) {
    return [
      {
        label: 'API',
        value: 'Unreachable',
        tone: 'down',
        hint: 'The browser cannot reach the API. Start it with docker compose up.',
      },
    ];
  }
  if (!data) return [];
  return [
    data.hermesAvailable
      ? {
          label: 'Hermes',
          value: `v${data.hermes.version}`,
          tone: 'ok',
          hint: `Hermes Agent ${data.hermes.version} (commit ${data.hermes.commit.slice(0, 7)}) runs every task.`,
        }
      : {
          label: 'Hermes',
          value: 'Not detected',
          tone: 'off',
          hint: 'The API host has no Hermes runtime, as in local development. Real-model runs need the Docker setup, which bundles Hermes; mock configs still run.',
        },
    keyedProviders(data).length > 0
      ? {
          label: 'Models',
          value: keyedProviders(data).join(' + '),
          tone: 'ok',
          hint: keysHint(keyedProviders(data)),
        }
      : {
          label: 'Models',
          value: 'Mock only',
          tone: 'off',
          hint: 'No model key is set (ANTHROPIC_API_KEY or OPENROUTER_API_KEY in .env). Only the free mock configs can run.',
        },
    data.runsInProgress > 0
      ? {
          label: 'Worker',
          value: `${data.runsInProgress} running`,
          tone: 'ok',
          hint: 'Runs in progress across all experiments.',
        }
      : data.runsWaiting > 0
        ? {
            label: 'Worker',
            value: 'Not taking runs',
            tone: 'down',
            hint: `${data.runsWaiting} runs are ready but none has started. Check that the worker is running: docker compose logs worker.`,
          }
        : { label: 'Worker', value: 'Idle', tone: 'off', hint: 'No runs in progress.' },
  ];
});

const overall = computed<Tone>(() => {
  const tones = rows.value.map((row) => row.tone);
  if (tones.includes('down')) return 'down';
  if (tones.includes('warn')) return 'warn';
  return tones.includes('ok') ? 'ok' : 'off';
});

/** The row whose explanation is open; rows open on hover, focus, click and tap. */
const openRow = ref<string | null>(null);

const dot: Record<Tone, string> = {
  ok: 'bg-success',
  warn: 'bg-warning',
  off: 'bg-mark',
  down: 'bg-danger',
};
</script>

<template>
  <div class="group-data-[collapsible=icon]:hidden">
    <ul class="px-2 py-1 text-xs" aria-label="System status">
      <li v-for="row in rows" :key="row.label">
        <Tooltip
          :open="openRow === row.label"
          disable-closing-trigger
          @update:open="(open: boolean) => (openRow = open ? row.label : null)"
        >
          <TooltipTrigger as-child>
            <button
              type="button"
              class="flex min-h-6 w-full items-center gap-2 rounded-sm text-left"
              @click="openRow = openRow === row.label ? null : row.label"
            >
              <span
                :class="cn('size-1.5 shrink-0 rounded-full', dot[row.tone])"
                aria-hidden="true"
              />
              <span class="text-muted-foreground">{{ row.label }}</span>
              <span class="ml-auto truncate font-medium text-sidebar-foreground">{{
                row.value
              }}</span>
            </button>
          </TooltipTrigger>
          <TooltipContent side="right" class="max-w-64">{{ row.hint }}</TooltipContent>
        </Tooltip>
      </li>
    </ul>
  </div>
  <Tooltip>
    <TooltipTrigger as-child>
      <button
        type="button"
        class="hidden justify-center rounded-sm py-2 group-data-[collapsible=icon]:flex"
        :aria-label="`System status: ${rows.map((row) => `${row.label} ${row.value}`).join(', ')}`"
      >
        <span :class="cn('size-2 rounded-full', dot[overall])" />
      </button>
    </TooltipTrigger>
    <TooltipContent side="right">
      <span v-for="row in rows" :key="row.label" class="block"
        >{{ row.label }}: {{ row.value }}</span
      >
    </TooltipContent>
  </Tooltip>
</template>
