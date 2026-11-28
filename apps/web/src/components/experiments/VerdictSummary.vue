<script setup lang="ts">
import { computed } from 'vue';
import { EQUIVALENCE_MARGIN, type ExperimentReport } from '@agent-evals/contracts';
import InfoTip from '@/components/common/InfoTip.vue';
import VerdictBadge from '@/components/common/VerdictBadge.vue';
import { count, points, usd } from '@/lib/format';
import { verdict as verdictStyles } from '@/lib/labels';
import { cn } from '@/lib/utils';
import IntervalBar from './IntervalBar.vue';

const props = defineProps<{ report: ExperimentReport }>();

const comparison = computed(() => props.report.comparison.passRate);
const verdict = computed(() => comparison.value.verdict);
const live = computed(() => ['queued', 'running'].includes(props.report.experiment.status));
const totalTasks = computed(() => props.report.tasks.length);

/** Config names, or the arm names when both arms run the same config (an A/A check). */
const names = computed(() => {
  const baseline = props.report.arms.baseline.configName;
  const candidate = props.report.arms.candidate.configName;
  return baseline === candidate
    ? { baseline: 'the baseline', candidate: 'The candidate', candidateInline: 'the candidate' }
    : { baseline, candidate, candidateInline: candidate };
});

const hasEstimate = computed(
  () => comparison.value.meanDifference !== null && !Number.isNaN(comparison.value.meanDifference),
);

const headline = computed(() => {
  // While runs are still finishing, the sentence says "so far": the result can change.
  const lead = live.value ? `So far, ${names.value.candidateInline}` : names.value.candidate;
  const margin = Math.round(EQUIVALENCE_MARGIN * 100);
  switch (verdict.value) {
    case 'better':
      return `${lead} passes more tasks than ${names.value.baseline}`;
    case 'worse':
      return `${lead} passes fewer tasks than ${names.value.baseline}`;
    case 'equivalent':
      return `${lead} and ${names.value.baseline} perform the same, within ±${margin} points`;
    case 'no_difference':
      return `${live.value ? 'So far, no' : 'No'} detectable difference between ${names.value.candidateInline} and ${names.value.baseline}`;
    default:
      return live.value ? 'Not enough data for a verdict yet' : 'Not enough data for a verdict';
  }
});

const pValue = computed(() => {
  const p = comparison.value.pValue;
  if (p === null || zeroSpread.value) return null;
  return p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(p < 0.01 ? 3 : 2)}`;
});

/** Every task differed by exactly the same amount (usually zero): no spread, so no real interval. */
const zeroSpread = computed(() => comparison.value.sdDifference === 0);
const ci = computed(() => (zeroSpread.value ? null : comparison.value.ci));
const trials = computed(() => props.report.experiment.trialsPerTask);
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
  const c = comparison.value;
  const n = c.n;
  const tasks = `${n} ${n === 1 ? 'task' : 'tasks'}`;
  const runs = `Each task ran ${trials.value} ${trials.value === 1 ? 'time' : 'times'} per config.`;
  if (verdict.value === 'insufficient_data') {
    return `${n} of ${totalTasks.value} tasks have judged runs in both configs; a verdict needs at least 6.${live.value ? ' It appears as runs finish.' : ''}`;
  }
  if (zeroSpread.value) {
    const same = c.meanDifference === 0;
    const aa = props.report.arms.baseline.configId === props.report.arms.candidate.configId;
    const typical = planning.value.typicalDetectable;
    // No observed spread means no interval; the planning spread still bounds what was missable.
    const bound = typical
      ? ` As a rough bound, ${tasks} usually miss differences smaller than about ${Math.round(typical * 100)} points, so this result cannot rule those out.`
      : '';
    if (same && aa) {
      return `As an A/A check should: all ${tasks} gave the same pass rate in both arms, so there is no variation to compute an interval from.${bound}`;
    }
    return same
      ? `All ${tasks} gave exactly the same pass rate in both configs, so there is no variation to compute an interval from. That is consistent with no difference, but these tasks did not separate the configs.${bound}`
      : `Every task moved by exactly ${points(c.meanDifference, 0, false)} points, so there is no spread to estimate uncertainty from. Treat the verdict with care and add trials before relying on it.`;
  }
  if (!ci.value) return '';
  const range = `${points(ci.value.low, 0, false)} to ${points(ci.value.high, 0, false)} points`;
  if (verdict.value === 'equivalent') {
    const margin = Math.round(EQUIVALENCE_MARGIN * 100);
    return `${runs} Averaged over ${tasks}, the pass rates differ by ${Math.abs(Math.round(c.meanDifference * 100))} points, and the whole 95% interval (${range}) lies within ±${margin} points. Any real difference is too small to matter: for practical purposes the two configs perform the same.`;
  }
  if (verdict.value === 'better' || verdict.value === 'worse') {
    const direction = verdict.value === 'better' ? 'higher' : 'lower';
    const side = verdict.value === 'better' ? 'above' : 'below';
    return `${runs} Averaged over ${tasks}, the candidate’s pass rate is ${Math.round(Math.abs(c.meanDifference) * 100)} points ${direction}, and the 95% interval stays ${side} zero, so the difference is unlikely to be noise. The true difference is plausibly anywhere from ${range}.`;
  }
  const detect = mde.value
    ? ` With ${tasks}, differences smaller than about ${Math.round(mde.value * 100)} points usually go unnoticed`
    : '';
  const more = planning.value.tasksFor10Points
    ? `; about ${planning.value.tasksFor10Points} tasks would be needed to detect 10 points.`
    : '.';
  return `The 95% interval runs from ${range} and includes zero, so this data cannot tell the two configs apart. That is not proof they are equal.${detect}${detect ? more : ''}`;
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
  <section aria-labelledby="verdict-heading" class="rounded-lg border p-6 bg-card">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <VerdictBadge :verdict="verdict" :interim="live" />
      <span class="text-sm text-muted-foreground">
        Pass rate, paired by task
        <InfoTip label="How the verdict is computed">
          For each task, the candidate’s pass rate minus the baseline’s. The verdict comes from the
          95% confidence interval of the mean difference across tasks (a paired t-test): tasks, not
          runs, are the unit, so one easy task repeated many times can’t inflate confidence.
        </InfoTip>
      </span>
    </div>

    <h2 id="verdict-heading" class="mt-3 text-xl leading-7">{{ headline }}</h2>

    <p v-if="hasEstimate" class="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span
        :class="
          cn('text-2xl font-semibold tracking-tight tabular-nums', verdictStyles[verdict].text)
        "
      >
        {{ points(comparison.meanDifference) }}
      </span>
      <span v-if="ci" class="text-base font-medium text-foreground tabular-nums">
        95% CI {{ points(ci.low, 0, false) }} to {{ points(ci.high, 0, false) }}
      </span>
      <span v-else-if="zeroSpread" class="text-sm text-muted-foreground"
        >no variation across tasks</span
      >
      <span class="text-sm text-muted-foreground tabular-nums">
        {{ count(comparison.n) }} {{ comparison.n === 1 ? 'task' : 'tasks' }} × {{ trials }}
        {{ trials === 1 ? 'trial' : 'trials' }}
      </span>
      <span
        v-if="pValue"
        class="text-sm text-muted-foreground tabular-nums"
        title="How often a difference at least this large would appear if the two configs were truly the same (paired t-test)"
        >{{ pValue }}</span
      >
    </p>

    <div class="mt-4 max-w-3xl">
      <IntervalBar
        :estimate="hasEstimate ? comparison.meanDifference : null"
        :low="ci?.low ?? null"
        :high="ci?.high ?? null"
        :detectable="band"
        :verdict="verdict"
      />
      <p v-if="band" class="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
        <span
          class="inline-block h-3 w-5 rounded-[2px] border border-mark bg-[repeating-linear-gradient(45deg,var(--mark)_0_1.5px,transparent_1.5px_5px)]"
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

    <p
      v-if="explanation"
      class="mt-4 max-w-[65ch] text-base leading-relaxed text-pretty text-muted-foreground"
    >
      {{ explanation }}
    </p>

    <dl class="mt-5 grid gap-x-8 gap-y-3 border-t pt-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
      <div class="space-y-0.5">
        <dt class="flex items-center gap-1 text-muted-foreground">
          Score difference
          <InfoTip
            label="About score difference"
            text="Weighted mean of check scores per run, so partial credit counts where the pass rate is all-or-nothing."
          />
        </dt>
        <dd class="font-medium tabular-nums">
          {{ points(score.meanDifference) }}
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
            Runs that hit a provider or platform error can’t be judged, so they are left out of the
            statistics. Counting them as failures instead gives
            {{ points(sensitivity.meanDifference)
            }}{{
              sensitivity.changesVerdict ? ', which changes the verdict.' : ' and the same verdict.'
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
  </section>
</template>
