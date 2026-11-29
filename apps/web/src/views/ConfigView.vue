<script setup lang="ts">
import { agentDisplayName, modelDisplayName } from '@/lib/display-names';
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowRight, Copy, FlaskConical } from '@lucide/vue';
import ErrorState from '@/components/common/ErrorState.vue';
import InfoTip from '@/components/common/InfoTip.vue';
import CodeBlock from '@/components/common/CodeBlock.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import ExperimentResult from '@/components/experiments/ExperimentResult.vue';
import PageBody from '@/components/layout/PageBody.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { configFields, isIdentifier } from '@/lib/config-diff';
import { dateTime, timeAgo } from '@/lib/format';
import { toYaml } from '@/lib/yaml';
import { isSetupExperiment, sortStudy, usePaidStudy } from '@/lib/paid-study';

const props = defineProps<{ id: string }>();
// The config list is small and already cached for the sidebar, so the page reads from it
// rather than fetching one config, and finds the source of a duplicate there too.
const { configs, experiments, paidExperiments } = usePaidStudy();

const config = computed(() =>
  configs.data.value?.find((c) => c.id === props.id && c.definition.model.provider !== 'mock'),
);
const fields = computed(() =>
  configFields.filter(
    (field) =>
      field.key !== 'mockErrorRate' &&
      (field.key !== 'routing' || config.value?.definition.model.provider === 'openrouter'),
  ),
);
const usedIn = computed(() =>
  sortStudy(
    paidExperiments.value.filter(
      (e) => e.baselineConfigId === props.id || e.candidateConfigId === props.id,
    ),
  ),
);
const definitionYaml = computed(() => (config.value ? toYaml(config.value.definition) : ''));

/** Set when this config was just made by duplicating another: offer the comparison next. */
const route = useRoute();
const source = computed(() =>
  typeof route.query.from === 'string'
    ? configs.data.value?.find(
        (c) => c.id === route.query.from && c.definition.model.provider !== 'mock',
      )
    : undefined,
);
</script>

<template>
  <PageHeader
    :crumbs="[
      { label: 'Agents', to: '/configs' },
      { label: config ? agentDisplayName(config.id, config.name) : id },
    ]"
    :title="config ? agentDisplayName(config.id, config.name) : undefined"
    :description="config?.description || undefined"
    :loading="configs.isPending.value"
  >
    <template v-if="config" #meta>
      <span class="font-mono text-[13px]">{{ config.id }}</span>
      <span>{{
        config.source === 'file'
          ? `From configs/${config.id}.yaml`
          : `Created here ${timeAgo(config.createdAt)}`
      }}</span>
      <span class="inline-flex items-center gap-1">
        Hash <span class="font-mono text-xs">{{ config.contentHash.slice(0, 12) }}</span>
        <InfoTip
          label="About the content hash"
          text="A hash of the definition. Experiments snapshot it, so a later edit never changes what an experiment ran."
        />
      </span>
    </template>
    <template v-if="config" #actions>
      <Button variant="outline" as-child>
        <RouterLink :to="`/configs/new?from=${config.id}`"><Copy /> Duplicate setup</RouterLink>
      </Button>
      <Button as-child>
        <RouterLink :to="`/experiments/new?baseline=${config.id}`"
          ><FlaskConical /> Plan with this setup</RouterLink
        >
      </Button>
    </template>
  </PageHeader>

  <PageBody>
    <ErrorState
      v-if="configs.isError.value"
      what="this agent setup"
      :error="configs.error.value"
      @retry="configs.refetch()"
    />
    <Skeleton v-else-if="configs.isPending.value" class="h-80 w-full max-w-3xl" />
    <ErrorState
      v-else-if="!config"
      what="this agent setup"
      :error="new Error(`No agent setup has the ID “${id}”.`)"
    />
    <template v-else>
      <Alert v-if="source" class="border-primary/30 bg-primary-soft/50">
        <AlertTitle>{{ agentDisplayName(config.id, config.name) }} is ready</AlertTitle>
        <AlertDescription class="flex flex-wrap items-center justify-between gap-3">
          <span
            >Next, measure what your change does: run it against
            {{ agentDisplayName(source.id, source.name) }}.</span
          >
          <Button size="sm" as-child>
            <RouterLink :to="`/experiments/new?baseline=${source.id}&candidate=${config.id}`">
              Compare with {{ agentDisplayName(source.id, source.name) }} <ArrowRight />
            </RouterLink>
          </Button>
        </AlertDescription>
      </Alert>
      <div class="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
        <section aria-labelledby="settings-heading" class="space-y-3">
          <div>
            <h2 id="settings-heading" class="text-base">Hermes settings</h2>
            <p class="mt-1 max-w-[60ch] text-sm text-muted-foreground">
              Each trial starts a fresh Hermes run with these settings. The task supplies its prompt
              and starting files.
            </p>
          </div>
          <dl class="divide-y rounded-lg border text-sm bg-card">
            <div
              v-for="field in fields"
              :key="field.key"
              class="grid grid-cols-[minmax(7rem,1fr)_minmax(0,2fr)] sm:grid-cols-[12rem_minmax(0,1fr)] items-baseline gap-4 px-4 py-3"
            >
              <dt class="flex items-center gap-1.5 text-muted-foreground">
                {{ field.label }} <InfoTip :text="field.hint" :label="`About ${field.label}`" />
              </dt>
              <dd
                :class="[
                  'break-words',
                  isIdentifier(field, field.value(config.definition)) && 'font-mono text-[13px]',
                ]"
              >
                <template v-if="field.key === 'model'">
                  <span class="font-sans text-sm">{{
                    modelDisplayName(config.definition.model.id)
                  }}</span>
                  <span
                    v-if="
                      modelDisplayName(config.definition.model.id) !== config.definition.model.id
                    "
                    class="mt-1 block text-xs text-muted-foreground"
                    >{{ config.definition.model.id }}</span
                  >
                </template>
                <template v-else>{{ field.value(config.definition) }}</template>
              </dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="definition-heading" class="space-y-3">
          <h2 id="definition-heading" class="text-base">
            Definition
            <span class="ml-1 font-mono text-xs font-normal text-muted-foreground">{{
              config.source === 'file' ? `configs/${config.id}.yaml` : 'YAML'
            }}</span>
          </h2>
          <CodeBlock :code="definitionYaml" wrap class="max-h-[40rem]" />
        </section>
      </div>

      <section aria-labelledby="used-heading" class="space-y-3">
        <h2 id="used-heading" class="text-base">Experiment history</h2>
        <ErrorState
          v-if="experiments.isError.value"
          what="paid experiments"
          :error="experiments.error.value"
          @retry="experiments.refetch()"
        />
        <Skeleton v-else-if="experiments.isPending.value" class="h-24 w-full" />
        <p
          v-else-if="usedIn.length === 0"
          class="rounded-lg border border-dashed p-4 text-sm text-muted-foreground bg-card"
        >
          No paid runs yet. Select this setup when you plan an experiment to build its history.
        </p>
        <div v-else class="overflow-hidden rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Experiment</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Result for this config</TableHead>
                <TableHead class="text-right">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="experiment in usedIn" :key="experiment.id">
                <TableCell class="whitespace-normal">
                  <RouterLink
                    :to="`/experiments/${experiment.id}`"
                    class="font-medium hover:underline"
                    >{{ experiment.name }}</RouterLink
                  >
                  <span
                    v-if="isSetupExperiment(experiment)"
                    class="mt-0.5 block text-xs text-muted-foreground"
                  >
                    Preflight run
                  </span>
                </TableCell>
                <TableCell class="text-muted-foreground">
                  {{
                    experiment.baselineConfigId === id && experiment.candidateConfigId === id
                      ? 'Both'
                      : experiment.baselineConfigId === id
                        ? 'Baseline'
                        : 'Candidate'
                  }}
                </TableCell>
                <TableCell><StatusBadge :status="experiment.status" /></TableCell>
                <TableCell>
                  <ExperimentResult
                    :experiment="experiment"
                    :from="experiment.candidateConfigId === id ? 'candidate' : 'baseline'"
                  />
                </TableCell>
                <TableCell
                  class="text-right text-muted-foreground"
                  :title="dateTime(experiment.createdAt)"
                  >{{ timeAgo(experiment.createdAt) }}</TableCell
                >
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </section>
    </template>
  </PageBody>
</template>
