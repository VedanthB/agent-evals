<script setup lang="ts">
import {
  ArrowRight,
  ListChecks,
  Play,
  Scale,
  SearchCheck,
  SlidersHorizontal,
  X,
} from '@lucide/vue';
import { motion } from 'motion-v';
import { Button } from '@/components/ui/button';
import { stagger } from '@/lib/motion';

/** The product in five steps, one per requirement of the brief, each linking to where it happens. */
const props = defineProps<{ latestExperiment?: string; latestFailure?: string }>();
const emit = defineEmits<{ hide: [] }>();

const steps = [
  {
    icon: ListChecks,
    title: 'Define tasks',
    text: 'Realistic jobs, each with automatic checks that decide pass or fail.',
    cta: 'Browse tasks',
    to: () => '/suites',
  },
  {
    icon: SlidersHorizontal,
    title: 'Pick two configs',
    text: 'Versions of your Hermes agent: model, tools, skills and memory.',
    cta: 'See configs',
    to: () => '/configs',
  },
  {
    icon: Play,
    title: 'Run an experiment',
    text: 'Hermes attempts every task several times under each config, in a sandbox.',
    cta: 'New experiment',
    to: () => '/experiments/new',
  },
  {
    icon: Scale,
    title: 'Read the verdict',
    text: 'Better, worse or no detectable difference, with a 95% confidence interval.',
    cta: 'Latest report',
    to: () => (props.latestExperiment ? `/experiments/${props.latestExperiment}` : '/experiments'),
  },
  {
    icon: SearchCheck,
    title: 'Inspect any run',
    text: 'Every step the agent took, and the evidence for each check.',
    cta: 'Latest failure',
    to: () => (props.latestFailure ? `/runs/${props.latestFailure}` : '/experiments'),
  },
];
</script>

<template>
  <section aria-labelledby="how-heading" class="rounded-lg border bg-card p-5">
    <div class="mb-4 flex items-start justify-between gap-4">
      <div>
        <h2 id="how-heading" class="text-base">How Agent Evals works</h2>
        <p class="mt-1 text-sm text-pretty text-muted-foreground">
          Find out whether a change to your agent made it better, and how sure you can be.
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Hide this introduction"
        @click="emit('hide')"
      >
        <X />
      </Button>
    </div>
    <ol class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <motion.li
        v-for="(step, index) in steps"
        :key="step.title"
        class="flex flex-col gap-2 rounded-md bg-subtle p-4"
        :initial="{ opacity: 0, y: 8 }"
        :animate="{ opacity: 1, y: 0 }"
        :transition="stagger(index)"
      >
        <span class="flex items-center gap-2">
          <span
            class="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary-strong"
          >
            <component :is="step.icon" class="size-4" aria-hidden="true" />
          </span>
          <span class="font-mono text-xs text-muted-foreground">{{ index + 1 }}</span>
        </span>
        <span class="text-sm font-semibold">{{ step.title }}</span>
        <span class="flex-1 text-[13px] leading-snug text-pretty text-muted-foreground">{{
          step.text
        }}</span>
        <RouterLink
          :to="step.to()"
          class="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline"
        >
          {{ step.cta }} <ArrowRight class="size-3.5" aria-hidden="true" />
        </RouterLink>
      </motion.li>
    </ol>
  </section>
</template>
