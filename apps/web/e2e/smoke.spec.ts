import { expect, test } from '@playwright/test';

/**
 * The main path on the free mock agents: plan an experiment, start it, read the verdict,
 * and open one run to see why it passed or failed.
 */
test('plans, runs and inspects a mock experiment', async ({ page }) => {
  await page.goto('/experiments/new?baseline=mock-sloppy&candidate=mock-careful&suite=agency-core');
  await expect(page.getByRole('heading', { name: 'New experiment' })).toBeVisible();

  // The name is suggested from the plan; the hypothesis must be written by hand.
  await expect(page.getByLabel('Name')).toHaveValue(
    /Mock agent \(careful\) vs Mock agent \(sloppy\)/,
  );
  await page
    .getByLabel('Hypothesis')
    .fill('The careful mock agent passes more tasks than the sloppy one.');
  await page.getByLabel('Trials per task').fill('1');
  await expect(page.getByText('Free', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Review and start' }).click();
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
  await expect(page.getByText(/model call/)).toBeVisible();
});
