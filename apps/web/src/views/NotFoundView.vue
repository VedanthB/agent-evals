<script setup lang="ts">
import { Compass } from '@lucide/vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
} from '@/components/ui/empty';
</script>

<template>
  <PageHeader :crumbs="[{ label: 'Not found' }]" title="Page not found" />
  <PageBody>
    <Empty class="py-24">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Compass /></EmptyMedia>
        <EmptyDescription
          >Return to the overview to find tasks, agent setups, or experiment
          reports.</EmptyDescription
        >
      </EmptyHeader>
      <EmptyContent>
        <Button as-child><RouterLink to="/">Back to overview</RouterLink></Button>
      </EmptyContent>
    </Empty>
  </PageBody>
</template>
