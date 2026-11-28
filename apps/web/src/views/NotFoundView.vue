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
  EmptyTitle,
} from '@/components/ui/empty';
</script>

<template>
  <PageHeader :crumbs="[{ label: 'Not found' }]" />
  <PageBody>
    <Empty class="py-24">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Compass /></EmptyMedia>
        <EmptyTitle class="text-lg">This page doesn’t exist</EmptyTitle>
        <EmptyDescription
          >The link may be old, or the experiment or run may have been removed.</EmptyDescription
        >
      </EmptyHeader>
      <EmptyContent>
        <Button as-child><RouterLink to="/experiments">Go to experiments</RouterLink></Button>
      </EmptyContent>
    </Empty>
  </PageBody>
</template>
