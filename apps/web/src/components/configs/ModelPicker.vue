<script setup lang="ts">
import { computed } from 'vue';
import type { ModelInfo } from '@agent-evals/contracts';
import { ComboboxContent } from 'reka-ui';
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxViewport,
} from '@/components/ui/combobox';
import { modelDisplayName } from '@/lib/display-names';

const props = defineProps<{
  models: ModelInfo[];
  invalid?: boolean;
  id?: string;
  descriptionId?: string;
}>();
const model = defineModel<string>({ required: true });
const selected = computed(() => props.models.find(({ id }) => id === model.value));
const rates = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 6,
});

function price({ pricing }: ModelInfo): string {
  return `${rates.format(pricing.inputPerMillion)} input · ${rates.format(pricing.outputPerMillion)} output / 1M tokens`;
}

function displayValue(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  return props.models.find((option) => option.id === value)?.name ?? modelDisplayName(value);
}
</script>

<template>
  <Combobox
    v-model="model"
    :disabled="!models.length"
    open-on-click
    :reset-model-value-on-clear="false"
  >
    <div class="relative min-w-0">
      <ComboboxInput
        :id="id"
        :display-value="displayValue"
        :aria-invalid="invalid || undefined"
        :aria-describedby="descriptionId"
        :placeholder="models.length ? 'Search by name or model ID' : 'No models available'"
      />
      <ComboboxContent
        position="inline"
        class="absolute inset-x-0 top-full z-30 mt-1 rounded-lg border bg-popover text-popover-foreground shadow-md"
      >
        <ComboboxViewport class="max-h-64">
          <ComboboxEmpty class="py-3 text-sm text-muted-foreground"
            >No model matches.</ComboboxEmpty
          >
          <ComboboxItem
            v-for="option in models"
            :key="option.id"
            :value="option.id"
            class="min-h-12"
          >
            <span class="min-w-0 flex-1">
              <span class="block font-medium">{{ option.name }}</span>
              <span class="block break-all font-mono text-xs text-muted-foreground">{{
                option.id
              }}</span>
              <span class="block text-xs text-muted-foreground">{{ price(option) }}</span>
            </span>
            <ComboboxItemIndicator />
          </ComboboxItem>
        </ComboboxViewport>
      </ComboboxContent>
    </div>
    <p v-if="selected" class="text-xs text-muted-foreground">{{ price(selected) }}</p>
  </Combobox>
</template>
