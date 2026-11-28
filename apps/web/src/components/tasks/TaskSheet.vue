<script setup lang="ts">
import { computed } from 'vue';
import { ExternalLink } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { taskSlug } from '@/lib/format';
import { useTask } from '@/lib/queries';
import TaskDetails from './TaskDetails.vue';

/** A task's prompt and checks beside the report, so reading it doesn't lose your place. */
const props = defineProps<{ taskId: string | null }>();
const emit = defineEmits<{ close: [] }>();

const task = useTask(computed(() => props.taskId ?? ''));
const suiteId = computed(() => props.taskId?.split('/')[0] ?? '');
</script>

<template>
  <Sheet :open="taskId !== null" @update:open="(open) => !open && emit('close')">
    <SheetContent
      class="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-2xl"
    >
      <SheetHeader class="border-b px-6 py-5">
        <SheetTitle class="pr-8 text-lg">{{ task.data.value?.title ?? 'Task' }}</SheetTitle>
        <SheetDescription class="font-mono text-xs">{{ taskId }}</SheetDescription>
      </SheetHeader>
      <div class="space-y-6 px-6 py-6">
        <ErrorState
          v-if="task.isError.value"
          what="this task"
          :error="task.error.value"
          @retry="task.refetch()"
        />
        <div v-else-if="task.isPending.value" class="space-y-3">
          <Skeleton class="h-24 w-full" />
          <Skeleton class="h-48 w-full" />
        </div>
        <template v-else-if="task.data.value">
          <TaskDetails :definition="task.data.value.definition" compact />
          <Button variant="outline" as-child>
            <RouterLink :to="`/suites/${suiteId}/tasks/${taskSlug(taskId ?? '')}`">
              <ExternalLink /> Open the task page, with its files
            </RouterLink>
          </Button>
        </template>
      </div>
    </SheetContent>
  </Sheet>
</template>
