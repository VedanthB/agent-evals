<script setup lang="ts">
import { useId } from 'vue';
import { Label } from '@/components/ui/label';

/** A labelled form control with its hint and, when invalid, the server's message. */
defineProps<{
  label: string;
  for?: string;
  hint?: string;
  error?: string;
  optional?: boolean;
}>();
defineSlots<{ default(props: { descriptionId?: string }): unknown }>();
const descriptionId = useId();
</script>

<template>
  <div class="space-y-2">
    <Label :for="$props.for" class="gap-1.5">
      {{ label }}
      <span v-if="optional" class="font-normal text-muted-foreground">optional</span>
    </Label>
    <slot :description-id="error || hint ? descriptionId : undefined" />
    <p v-if="error" :id="descriptionId" class="text-sm text-danger-foreground" role="alert">
      {{ error }}
    </p>
    <p v-else-if="hint" :id="descriptionId" class="text-sm text-pretty text-muted-foreground">
      {{ hint }}
    </p>
  </div>
</template>
