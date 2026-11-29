<script setup lang="ts">
import type { TaskDefinition } from '@agent-evals/contracts';
import PromptContent from '@/components/common/PromptContent.vue';
import TaskGrading from './TaskGrading.vue';

defineProps<{ definition: TaskDefinition }>();
</script>

<template>
  <div class="min-w-0 space-y-6">
    <section class="space-y-3">
      <h2 class="text-base">Task prompt</h2>
      <PromptContent :text="definition.prompt" compact />
    </section>
    <TaskGrading :definition="definition" />
    <section v-if="definition.referenceAnswer" class="space-y-2">
      <h2 class="text-base">Reference reply</h2>
      <p class="rounded-lg border bg-card px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap">
        {{ definition.referenceAnswer }}
      </p>
    </section>
  </div>
</template>
