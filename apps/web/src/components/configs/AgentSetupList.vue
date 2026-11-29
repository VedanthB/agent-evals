<script setup lang="ts">
import { ArrowRight } from '@lucide/vue';
import type { ConfigRow } from '@agent-evals/contracts';
import { Badge } from '@/components/ui/badge';
import { agentDisplayName, modelDisplayName } from '@/lib/display-names';
import { providerLabel } from '@/lib/labels';

defineProps<{ configs: ConfigRow[] }>();

const includedDescriptions = new Map([
  ['haiku-baseline', 'Reference setup for model, skill and memory comparisons.'],
  ['haiku-playbook', 'Haiku with the agency’s working rules available as a skill.'],
  ['haiku-memory', 'Haiku with the suite’s client facts loaded into memory.'],
  ['sonnet-baseline', 'The standard Hermes setup with Sonnet as its model.'],
]);

function skillLabel(id: string): string {
  return id === 'agency-playbook' ? 'Agency Playbook' : id;
}
</script>

<template>
  <ul class="m-0 list-none divide-y overflow-hidden rounded-xl border bg-card">
    <li v-for="config in configs" :key="config.id">
      <RouterLink
        :to="{ name: 'config', params: { id: config.id } }"
        class="group grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 px-4 py-4 outline-offset-[-2px] transition-colors hover:bg-subtle sm:px-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] lg:items-center lg:gap-x-8"
      >
        <div class="min-w-0">
          <h3 class="break-words text-base leading-snug group-hover:text-primary-strong">
            {{ agentDisplayName(config.id, config.name) }}
          </h3>
          <p
            v-if="config.description || includedDescriptions.has(config.id)"
            class="mt-1 max-w-[65ch] text-pretty text-sm text-muted-foreground"
          >
            {{ includedDescriptions.get(config.id) ?? config.description }}
          </p>
        </div>
        <dl
          class="col-span-2 row-start-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 text-sm sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] lg:col-span-1 lg:row-start-1 lg:col-start-2"
        >
          <div class="min-w-0">
            <dt class="text-xs text-muted-foreground">Model</dt>
            <dd class="mt-0.5 break-words">
              {{ modelDisplayName(config.definition.model.id) }}
              <span class="block text-xs text-muted-foreground">{{
                providerLabel[config.definition.model.provider]
              }}</span>
            </dd>
          </div>
          <div class="col-start-1 row-start-2 min-w-0 sm:col-start-2 sm:row-start-1">
            <dt class="text-xs text-muted-foreground">Skills</dt>
            <dd class="mt-0.5 break-words">
              {{ config.definition.skills.map(skillLabel).join(', ') || 'None' }}
            </dd>
          </div>
          <div class="col-start-2 row-start-1 min-w-0 sm:col-start-3">
            <dt class="text-xs text-muted-foreground">Memory</dt>
            <dd class="mt-0.5">
              <Badge :variant="config.definition.memory === 'on' ? 'secondary' : 'outline'">
                {{ config.definition.memory === 'on' ? 'On' : 'Off' }}
              </Badge>
            </dd>
          </div>
        </dl>
        <ArrowRight
          aria-hidden="true"
          class="col-start-2 row-start-1 mt-0.5 size-4 text-muted-foreground group-hover:text-primary-strong lg:col-start-3 lg:mt-0"
        />
      </RouterLink>
    </li>
  </ul>
</template>
