<script setup lang="ts">
import { computed } from 'vue';
import ErrorState from '@/components/common/ErrorState.vue';
import TabNav from '@/components/common/TabNav.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import FileBrowser from '@/components/runs/FileBrowser.vue';
import TaskDetails from '@/components/tasks/TaskDetails.vue';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { useSuite, useTask } from '@/lib/queries';
import { useQueryParam } from '@/lib/route-state';

const props = defineProps<{ suiteId: string; taskSlug: string }>();
const task = useTask(() => `${props.suiteId}/${props.taskSlug}`);
const suite = useSuite(() => props.suiteId);

/** The file tab lives in the URL like every other tab, so a check script can be linked. */
type FileTab = 'fixtures' | 'checks' | 'solution';
const files = useQueryParam<FileTab>('files', 'fixtures', ['fixtures', 'checks', 'solution']);
const definition = computed(() => task.data.value?.definition);
const defaults = computed(() => suite.data.value?.definition.defaults);
</script>

<template>
  <PageHeader
    :crumbs="[
      { label: 'Tasks', to: '/suites' },
      { label: suite.data.value?.name ?? suiteId, to: `/suites/${suiteId}` },
      { label: task.data.value?.title ?? taskSlug },
    ]"
    :title="task.data.value?.title"
    :loading="task.isPending.value"
  >
    <template v-if="task.data.value && definition" #meta>
      <span class="font-mono text-[13px]">suites/{{ suiteId }}/tasks/{{ taskSlug }}/task.yaml</span>
      <span v-if="definition.tags.length">{{ definition.tags.join(' · ') }}</span>
      <span class="tabular-nums">
        {{
          definition.limits.maxTurns
            ? `Up to ${definition.limits.maxTurns} turns`
            : 'Turn limit from the config'
        }}
        · {{ definition.limits.timeoutSeconds ?? defaults?.timeoutSeconds ?? '—' }} s
      </span>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="task.isError.value"
      what="this task"
      :error="task.error.value"
      @retry="task.refetch()"
    />
    <div v-else-if="task.isPending.value" class="grid gap-4">
      <Skeleton class="h-40 w-full" />
      <Skeleton class="h-64 w-full" />
    </div>
    <TaskDetails v-else-if="task.data.value && definition" :definition="definition">
      <template #after-prompt>
        <section aria-labelledby="files-heading" class="space-y-3">
          <h2 id="files-heading" class="text-base">Files</h2>
          <Tabs v-model="files" class="gap-3">
            <TabNav
              id="task-files"
              :tabs="[
                { value: 'fixtures', label: 'Starting files' },
                { value: 'checks', label: 'Check scripts' },
                { value: 'solution', label: 'Reference solution' },
              ]"
            />
            <TabsContent value="fixtures">
              <p class="mb-3 text-sm text-muted-foreground">
                Copied into the agent’s workspace before the run.
              </p>
              <FileBrowser
                :files="task.data.value.files.fixtures"
                empty-text="The agent starts with an empty workspace."
              />
            </TabsContent>
            <TabsContent value="checks">
              <p class="mb-3 text-sm text-muted-foreground">
                Copied in only after the agent has stopped, so it can’t read or change them.
              </p>
              <FileBrowser
                :files="task.data.value.files.checks"
                empty-text="No check scripts; this task’s checks need none."
              />
            </TabsContent>
            <TabsContent value="solution">
              <p class="mb-3 text-sm text-muted-foreground">
                A correct result. Self-tests confirm it passes every check, and the mock agent
                writes it.
              </p>
              <FileBrowser
                :files="{ ...task.data.value.files.fixtures, ...task.data.value.files.solution }"
                :before="task.data.value.files.fixtures"
                empty-text="No reference files."
              />
            </TabsContent>
          </Tabs>
        </section>
      </template>
    </TaskDetails>
  </PageBody>
</template>
