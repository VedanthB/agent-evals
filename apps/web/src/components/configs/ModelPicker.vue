<script setup lang="ts">
import { computed, ref } from 'vue';
import { Check, ChevronsUpDown } from '@lucide/vue';
import type { ModelInfo } from '@agent-evals/contracts';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

const props = defineProps<{ models: ModelInfo[]; invalid?: boolean; id?: string }>();
const model = defineModel<string>({ required: true });

const open = ref(false);

/** Agents call tools, so only models that support tool calling are offered. */
const groups = computed(() => {
  const usable = props.models.filter((m) => m.supportsTools);
  return [
    { label: 'Offline', models: usable.filter((m) => m.provider === 'mock') },
    // Anthropic's list is short and runs from cheapest to most capable; keep that order.
    { label: 'Anthropic', models: usable.filter((m) => m.provider === 'anthropic') },
    {
      label: 'OpenRouter',
      models: usable
        .filter((m) => m.provider === 'openrouter')
        .sort((a, b) => a.id.localeCompare(b.id)),
    },
  ].filter((group) => group.models.length > 0);
});

const selected = computed(() => props.models.find((m) => m.id === model.value));

function price(m: ModelInfo): string {
  if (m.provider === 'mock') return 'Free';
  const base = `$${m.pricing.inputPerMillion.toFixed(2)} in · $${m.pricing.outputPerMillion.toFixed(2)} out per M tokens`;
  const long = m.pricing.longContext;
  return long
    ? `${base}; more above ${Math.round(long.aboveInputTokens / 1000)}K-token prompts`
    : base;
}

function choose(id: string) {
  model.value = id;
  open.value = false;
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <Button
        :id="id"
        variant="outline"
        role="combobox"
        :aria-expanded="open"
        :aria-invalid="invalid || undefined"
        class="h-auto min-h-9 w-full justify-between py-1.5 font-normal"
      >
        <span v-if="selected" class="min-w-0 text-left">
          <span class="block truncate font-mono text-[13px]">{{ selected.id }}</span>
          <span class="block truncate text-xs text-muted-foreground">{{ price(selected) }}</span>
        </span>
        <span v-else class="text-muted-foreground">Choose a model</span>
        <ChevronsUpDown class="ml-2 size-4 shrink-0 opacity-60" />
      </Button>
    </PopoverTrigger>
    <PopoverContent
      class="w-(--reka-popover-trigger-width) max-w-[calc(100vw-2rem)] p-0"
      align="start"
    >
      <Command>
        <CommandInput placeholder="Search models" />
        <CommandList class="max-h-80">
          <CommandEmpty>No model matches.</CommandEmpty>
          <CommandGroup v-for="group in groups" :key="group.label" :heading="group.label">
            <CommandItem v-for="m in group.models" :key="m.id" :value="m.id" @select="choose(m.id)">
              <Check :class="cn('size-4 shrink-0', m.id === model ? 'opacity-100' : 'opacity-0')" />
              <span class="min-w-0 flex-1">
                <span class="block truncate font-mono text-[13px]">{{ m.id }}</span>
                <span class="block truncate text-xs text-muted-foreground"
                  >{{ m.name }} · {{ price(m) }}</span
                >
              </span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>
</template>
