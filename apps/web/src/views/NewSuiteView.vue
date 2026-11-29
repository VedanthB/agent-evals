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
    <SuiteCreateForm
      class="w-full max-w-3xl rounded-xl border bg-card p-4 sm:p-6"
      continue-to-task
      @created="created"
      @cancel="router.push('/suites')"
    />
  </PageBody>
</template>
