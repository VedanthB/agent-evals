import { expect, test } from '@playwright/test';
import type { ExperimentDefinitionView, ExperimentSummary } from '@agent-evals/contracts';

/**
 * The main path on the free mock agents: plan an experiment, start it, read the verdict,
 * and open one run to see why it passed or failed.
 */
test('plans, runs and inspects a mock experiment', async ({ page }) => {
  // One matched pair covers the UI journey without timing a full suite on CI hardware.
  await page.goto(
    '/experiments/new?baseline=mock-sloppy&candidate=mock-careful&task=agency-core%2Flead-source-conversion',
  );
  await expect(page.getByRole('heading', { name: 'Plan experiment' })).toBeVisible();

  // The name is suggested from the plan; the hypothesis must be written by hand.
  await expect(page.getByLabel('Name')).toHaveValue(
    /Mock agent \(careful\) vs Mock agent \(sloppy\)/,
  );
  await page
    .getByLabel('Hypothesis')
    .fill('The careful mock agent passes more tasks than the sloppy one.');
  await page.getByLabel('Trials per task').fill('1');
  await expect(page.getByText('1 of 10 tasks selected')).toBeVisible();
  await expect(page.getByText('1 task × 1 trial × 2 setups')).toBeVisible();
  await expect(page.getByText('Free', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Review run plan' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Mock agent (careful)');
  await dialog.getByRole('button', { name: 'Start experiment' }).click();

  await page.waitForURL(/\/experiments\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Completed', { exact: true }).first()).toBeVisible({
    timeout: 90_000,
  });
  await expect(page.getByText('Pass rate, paired by task')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Metrics' })).toBeVisible();

  await page.getByRole('tab', { name: /Tasks/ }).click();
  await expect(page).toHaveURL(/tab=tasks/);
  await page
    .getByRole('link', { name: /Candidate trial 1/ })
    .first()
    .click();

  await page.waitForURL(/\/runs\/[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { name: 'Checks' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Trace' })).toBeVisible();
  await expect(page.getByText(/model call/).first()).toBeVisible();

  const snapshot = page.getByRole('link', { name: 'Task snapshot' });
  await expect(snapshot).toBeVisible();
  await snapshot.click();
  await expect(page.getByText('Experiment snapshot', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Task prompt' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open experiment' })).toBeVisible();
});

test('keeps real experiments visible after a failure before billing and excludes development runs', async ({
  page,
}) => {
  const queued = {
    id: '2bdcd67c-7208-4703-8f0f-4393d80f3b31',
    name: 'Queued real comparison',
    hypothesis: 'The candidate improves the pass rate.',
    suiteId: 'agency-core',
    baselineConfigId: 'haiku-baseline',
    candidateConfigId: 'haiku-playbook',
    usesRealModel: true,
    trialsPerTask: 1,
    budgetUsd: 1,
    spentUsd: 0,
    status: 'queued',
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
    progress: {
      total: 2,
      queued: 2,
      running: 0,
      finished: 0,
      passed: 0,
      failed: 0,
      errored: 0,
      cancelled: 0,
    },
    result: null,
  } satisfies ExperimentSummary;
  await page.route('**/api/experiments', async (route) => {
    const response = await route.fetch();
    const experiments = (await response.json()) as ExperimentSummary[];
    await route.fulfill({
      response,
      json: [
        queued,
        {
          ...queued,
          id: '1560919f-feac-4051-8b7c-e3c0490cb070',
          name: 'Offline QA comparison',
          usesRealModel: false,
        },
        {
          ...queued,
          id: '2af27399-7d32-4156-b8ca-708640314d0d',
          name: 'Development validation run',
          status: 'completed',
          spentUsd: 0.1,
        },
        {
          ...queued,
          id: '7c065fbb-d805-4fcf-8ef1-e97ff300e07e',
          name: 'Newly completed experiment',
          status: 'completed',
          spentUsd: 0.1,
        },
        {
          ...queued,
          id: '91c5ad2b-70e6-42e1-a6c7-2998d0dca127',
          name: 'Experiment that failed before billing',
          status: 'completed',
          finishedAt: queued.createdAt,
          progress: { ...queued.progress, queued: 0, finished: 2, errored: 2 },
        },
        ...experiments,
      ],
    });
  });
  await page.goto('/experiments?show=preflight');
  const history = page.getByRole('region', { name: 'Experiment history' });
  await expect(history.getByRole('link', { name: queued.name })).toHaveAttribute(
    'href',
    `/experiments/${queued.id}`,
  );
  await expect(history.getByRole('link', { name: 'Newly completed experiment' })).toBeVisible();
  await expect(
    history.getByRole('link', { name: 'Experiment that failed before billing' }),
  ).toBeVisible();
  await expect(history.getByRole('link', { name: 'Offline QA comparison' })).toHaveCount(0);
  await expect(history.getByRole('link', { name: 'Development validation run' })).toHaveCount(0);
  await expect(history.getByRole('combobox')).toHaveCount(0);
});

test('waits for the saved task selection before estimating a copied plan', async ({ page }) => {
  const memoryStudy = '94feae33-a3c5-4d90-8dfb-b84a2e739708';
  let finishLoading!: () => void;
  const loading = new Promise<void>((resolve) => {
    finishLoading = resolve;
  });
  await page.route(`**/api/experiments/${memoryStudy}/definition`, async (route) => {
    const response = await route.fetch();
    const definition = (await response.json()) as ExperimentDefinitionView;
    await loading;
    await route.fulfill({ response, json: { ...definition, tasks: definition.tasks.slice(0, 2) } });
  });
  await page.goto(`/experiments/new?from=${memoryStudy}`);
  try {
    await expect(page.getByText('Loading the saved run plan…')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Review run plan' })).toHaveCount(0);
  } finally {
    finishLoading();
  }
  await expect(page.getByText('2 of 10 tasks selected')).toBeVisible();
  await expect(page.getByText('2 tasks × 3 trials × 2 setups')).toBeVisible();
});
