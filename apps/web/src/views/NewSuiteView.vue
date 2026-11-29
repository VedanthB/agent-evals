<script setup lang="ts">
import { useRouter } from 'vue-router';
import { toast } from 'vue-sonner';
import type { SuiteRow } from '@agent-evals/contracts';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import SuiteCreateForm from '@/components/tasks/SuiteCreateForm.vue';

const router = useRouter();

function created(suite: SuiteRow, addTask: boolean) {
  toast.success('Suite created');
  void router.push(
    addTask ? { name: 'task-new', query: { suite: suite.id } } : `/suites/${suite.id}`,
  );
}
</script>

<template>
  <PageHeader
    :crumbs="[{ label: 'Tasks', to: '/suites' }, { label: 'Create suite' }]"
    title="Create suite"
    description="Group tasks that test the same kind of work, then add the first task."
  />

  <PageBody>
    <div class="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,43rem)_minmax(13rem,20rem)]">
      <SuiteCreateForm
        class="rounded-xl border bg-card p-4 sm:p-6"
        continue-to-task
        @created="created"
        @cancel="router.push('/suites')"
      />
      <aside
        aria-labelledby="suite-example"
        class="space-y-2 rounded-xl border bg-subtle p-4 sm:p-5"
      >
        <h2 id="suite-example" class="text-base">Example suite</h2>
        <p class="font-medium">Lead follow-up quality</p>
        <p class="text-muted-foreground">
          Group tasks for writing a first reply, assigning an owner and updating pipeline stages.
          Choose the suite when you plan a comparison, then pick the tasks both setups will receive.
        </p>
      </aside>
    </div>
  </PageBody>
</template>
