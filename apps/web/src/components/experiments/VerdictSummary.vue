<script setup lang="ts">
import { computed } from 'vue';
import { ChevronDown } from '@lucide/vue';
import { EQUIVALENCE_MARGIN, type ExperimentReport } from '@agent-evals/contracts';
import InfoTip from '@/components/common/InfoTip.vue';
import VerdictBadge from '@/components/common/VerdictBadge.vue';
import { count, percent, points, usd } from '@/lib/format';
import { verdict as verdictStyles } from '@/lib/labels';
import { cn } from '@/lib/utils';
import IntervalBar from './IntervalBar.vue';

const props = defineProps<{ report: ExperimentReport }>();

const comparison = computed(() => props.report.comparison.passRate);
const verdict = computed(() => comparison.value.verdict);
const live = computed(() => ['queued', 'running'].includes(props.report.experiment.status));
const totalTasks = computed(() => props.report.tasks.length);

const hasEstimate = computed(
  () => comparison.value.n > 0 && Number.isFinite(comparison.value.meanDifference),
);

const headline = computed(() => {
  const margin = Math.round(EQUIVALENCE_MARGIN * 100);
  switch (verdict.value) {
    case 'better':
      return 'The candidate passed more often';
    case 'worse':
      return 'The candidate passed less often';
    case 'equivalent':
      return `Pass rates were equivalent within ±${margin} points`;
    case 'no_difference':
      return 'No detectable difference in pass rate';
    default:
      return live.value ? 'Not enough data for a verdict yet' : 'Not enough data for a verdict';
  }
});

const pValue = computed(() => {
  const p = comparison.value.pValue;
  if (p === null || (zeroSpread.value && comparison.value.meanDifference === 0)) return null;
  return p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(p < 0.01 ? 3 : 2)}`;
});

/** Every task differed by exactly the same amount (usually zero): no spread, so no real interval. */
const zeroSpread = computed(() => comparison.value.sdDifference === 0);
const ci = computed(() => (zeroSpread.value ? null : comparison.value.ci));
const planning = computed(() => props.report.comparison.planning);
const mde = computed(() => comparison.value.minimumDetectableEffect);
/** The planning estimate in points, shown beside the observed one so the two never seem to disagree. */
const planned = computed(() =>
  planning.value.typicalDetectable ? Math.round(planning.value.typicalDetectable * 100) : null,
);
/** The hatched band: the observed detectable effect, or with no spread the planning bound. */
const band = computed(
  () => mde.value || (zeroSpread.value ? (planning.value.typicalDetectable ?? null) : null),
);

const explanation = computed(() => {
  const result = comparison.value;
  switch (result.verdict) {
    case 'insufficient_data':
      return 'A verdict needs six tasks with a judged run under each setup.';
    case 'equivalent':
      return `The entire 95% interval fits within ±${Math.round(EQUIVALENCE_MARGIN * 100)} points, the margin used for practical equivalence.`;
    case 'better':
    case 'worse':
      if (zeroSpread.value)
        return 'All paired tasks moved by the same amount. The sign test checks how often that direction could occur by chance.';
      return `The entire 95% interval favors the ${result.verdict === 'better' ? 'candidate' : 'baseline'}.`;
    default:
      return zeroSpread.value
        ? 'The two setups had the same pass rate on every paired task. The observed differences have no spread to estimate an interval.'
        : 'The 95% interval includes zero, leaving the direction of the difference uncertain.';
  }
});

const errored = computed(
  () => props.report.arms.baseline.runs.errored + props.report.arms.candidate.runs.errored,
);
const free = computed(() =>
  (['baseline', 'candidate'] as const).every(
    (arm) =>
      props.report.arms[arm].modelId.startsWith('mock/') && !props.report.arms[arm].costUsd.mean,
  ),
);
/** Relative change in cost per run, e.g. "+120%"; null when either side is unknown or zero. */
const costChange = computed(() => {
  const before = props.report.arms.baseline.costUsd.mean;
  const after = props.report.arms.candidate.costUsd.mean;
  if (!before || after === null) return null;
  const change = Math.round(((after - before) / before) * 100);
  return `${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(change)}%`;
});
const sensitivity = computed(() => props.report.comparison.erroredCountedAsFailed);
const score = computed(() => props.report.comparison.score);
</script>

<template>
  <section aria-labelledby="verdict-heading" class="min-w-0 rounded-lg border bg-card p-5 sm:p-6">
    <h2 id="verdict-heading" class="mb-3 text-xl leading-tight sm:text-2xl">
      {{ live && verdict !== 'insufficient_data' ? `So far: ${headline}` : headline }}
    </h2>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <VerdictBadge :verdict="verdict" :interim="live" />
      <span class="text-sm text-muted-foreground">
        Pass rate, paired by task
        <InfoTip label="How the verdict is computed">
          For each task, subtract its baseline pass rate from its candidate pass rate. Each task
          gets equal weight. A paired t-test gives a 95% interval when task differences vary. When
          all tasks move by the same nonzero amount, the exact sign test measures how surprising the
          shared direction is.
        </InfoTip>
      </span>
    </div>

    <p v-if="hasEstimate" class="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span
        :class="
          cn('text-2xl font-semibold tracking-tight tabular-nums', verdictStyles[verdict].text)
        "
      >
        {{ points(comparison.meanDifference, 1) }}
      </span>
      <span v-if="ci" class="text-base font-medium text-foreground tabular-nums">
        95% interval {{ points(ci.low, 1, false) }} to {{ points(ci.high, 1, false) }}
      </span>
      <span v-else-if="zeroSpread" class="text-sm text-muted-foreground"
        >no variation across tasks</span
      >
      <span class="text-sm text-muted-foreground tabular-nums">
        {{ count(comparison.n) }} of {{ count(totalTasks) }} tasks paired
      </span>
    </p>

    <div v-if="hasEstimate" class="mt-3 max-w-3xl">
      <p v-if="comparison.n" class="mb-2 text-sm text-muted-foreground">
        Baseline pass rate
        <strong class="font-semibold text-foreground">{{
          percent(report.arms.baseline.passRate.mean, 1)
        }}</strong>
        <span class="mx-1" aria-hidden="true">→</span>
        candidate
        <strong class="font-semibold text-foreground">{{
          percent(report.arms.candidate.passRate.mean, 1)
        }}</strong>
      </p>
    </div>

    <p class="mt-4 max-w-[65ch] text-base leading-relaxed text-pretty text-muted-foreground">
      {{ explanation }}
    </p>

    <div v-if="$slots.observation" class="mt-5 rounded-md bg-subtle px-4 py-3">
      <slot name="observation" />
    </div>

    <details class="group mt-5 border-t pt-3">
      <summary
        class="flex min-h-8 cursor-pointer list-none items-center justify-between gap-3 rounded-sm text-sm font-medium hover:text-primary-strong [&::-webkit-details-marker]:hidden"
      >
        Statistical details
        <ChevronDown
          aria-hidden="true"
          class="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <div v-if="hasEstimate" class="mt-3">
        <p v-if="pValue" class="mb-2 text-sm text-muted-foreground tabular-nums">
          {{ zeroSpread ? 'Exact sign test' : 'Paired t-test' }} · {{ pValue }}
        </p>
        <IntervalBar
          :estimate="hasEstimate ? comparison.meanDifference : null"
          :low="ci?.low ?? null"
          :high="ci?.high ?? null"
          :detectable="band"
          :verdict="verdict"
        />
        <p v-if="band" class="mt-1 flex items-start gap-2 text-xs text-muted-foreground">
          <span
            class="mt-0.5 inline-block h-3 w-5 shrink-0 rounded-[2px] border border-mark bg-[repeating-linear-gradient(45deg,var(--mark)_0_1.5px,transparent_1.5px_5px)]"
            aria-hidden="true"
          />
          <template v-if="mde">
            Hatched: differences smaller than about ±{{ Math.round(mde * 100) }} pts, which this
            experiment usually misses at the spread it observed{{
              planned && planned !== Math.round(mde * 100)
                ? ` (planned ±${planned} before any runs)`
                : ''
            }}. A result can still land inside it.
          </template>
          <template v-else>
            Hatched: about ±{{ planned }} pts, a rough bound from the planning spread; with no
            variation across tasks there is nothing to compute it from.
          </template>
        </p>
      </div>
      <dl class="mt-5 grid gap-x-8 gap-y-3 border-t pt-4 text-sm sm:grid-cols-2">
        <div class="space-y-0.5">
          <dt class="flex items-center gap-1 text-muted-foreground">
            Score difference
            <InfoTip
              label="About score difference"
              text="Weighted mean of check scores per run, so partial credit counts where the pass rate is all-or-nothing."
            />
          </dt>
          <dd class="font-medium tabular-nums">
            {{ points(score.n ? score.meanDifference : null) }}
            <span
              v-if="score.ci && score.sdDifference !== 0"
              class="font-normal text-muted-foreground"
            >
              ({{ points(score.ci.low, 0, false) }} to {{ points(score.ci.high, 0, false) }})
            </span>
          </dd>
        </div>
        <div class="space-y-0.5">
          <dt class="flex items-center gap-1 text-muted-foreground">
            Errored runs
            <InfoTip label="About errored runs">
              Runs that hit a provider or platform error can’t be judged, so they are left out of
              the statistics. Counting them as failures instead gives
              {{ points(sensitivity.meanDifference)
              }}{{
                sensitivity.changesVerdict
                  ? ', which changes the verdict.'
                  : ' and the same verdict.'
              }}
            </InfoTip>
          </dt>
          <dd class="font-medium tabular-nums">
            {{ errored === 0 ? 'None' : `${errored} excluded` }}
            <span
              v-if="errored > 0"
              :class="
                sensitivity.changesVerdict
                  ? 'text-warning-foreground'
                  : 'font-normal text-muted-foreground'
              "
            >
              ·
              {{
                sensitivity.changesVerdict
                  ? 'verdict depends on them'
                  : 'verdict unchanged if counted as failures'
              }}
            </span>
          </dd>
        </div>
        <div class="space-y-0.5">
          <dt class="flex items-center gap-1 text-muted-foreground">
            Cost per run
            <InfoTip
              label="About cost per run"
              text="Mean model cost of a judged run in each config. Quality is only half the decision."
            />
          </dt>
          <dd class="font-medium tabular-nums">
            <template v-if="free">Free (mock model)</template>
            <template v-else>
              {{ usd(report.arms.baseline.costUsd.mean) }} →
              {{ usd(report.arms.candidate.costUsd.mean) }}
              <span v-if="costChange !== null" class="font-normal text-muted-foreground"
                >({{ costChange }})</span
              >
            </template>
          </dd>
        </div>
        <div
          v-if="!zeroSpread && (planning.tasksFor10Points || planning.tasksFor20Points)"
          class="space-y-0.5"
        >
          <dt class="flex items-center gap-1 text-muted-foreground">
            Tasks for a follow-up
            <InfoTip
              label="About tasks needed"
              text="How many tasks a follow-up experiment would need to detect a 10- or 20-point difference 80% of the time, at the spread observed here."
            />
          </dt>
          <dd class="font-medium tabular-nums">
            {{ planning.tasksFor10Points ?? 'over 1,000' }} for 10 pts ·
            {{ planning.tasksFor20Points ?? 'over 1,000' }} for 20 pts
            <span class="block font-normal text-muted-foreground"
              >this one had {{ comparison.n }}</span
            >
          </dd>
        </div>
      </dl>
    </details>
  </section>
</template>
