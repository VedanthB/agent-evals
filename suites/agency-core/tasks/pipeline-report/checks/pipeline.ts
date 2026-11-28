/**
 * Scores pipeline_report.json: 12 stage values (count and amount for six stages), open_amount
 * and weighted_forecast. Partial credit is the share of those 14 values that are right; stray
 * stage keys count as wrong values. Money may differ by at most one cent.
 */
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'pipeline_report.json';
const TOLERANCE = 0.01;

const STAGES: Record<string, { count: number; amount: number }> = {
  new: { count: 3, amount: 3700 },
  qualified: { count: 0, amount: 0 },
  proposal: { count: 5, amount: 16800 },
  negotiation: { count: 3, amount: 20500 },
  won: { count: 3, amount: 11900 },
  lost: { count: 2, amount: 6000 },
};
const OPEN_AMOUNT = 41000;
const WEIGHTED_FORECAST = 22937.5;

function finish(score: number, details: string, passed: boolean): never {
  const value = passed ? 1 : Math.min(0.999, Math.max(0, Math.round(score * 1000) / 1000));
  console.log(JSON.stringify({ score: value, details }));
  process.exit(passed ? 0 : 1);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function main(): void {
  if (!existsSync(FILE)) finish(0, `${FILE} was not written`, false);
  let report: unknown;
  try {
    report = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (error) {
    finish(0, `${FILE} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, false);
  }
  if (!isObject(report)) finish(0, `${FILE} must hold a JSON object`, false);

  const problems: string[] = [];
  let right = 0;
  let total = 0;
  const expectNumber = (label: string, actual: unknown, expected: number): void => {
    total += 1;
    if (typeof actual === 'number' && Math.abs(actual - expected) <= TOLERANCE) {
      right += 1;
    } else {
      problems.push(`${label} is ${JSON.stringify(actual)}, expected ${expected}`);
    }
  };

  const stages = isObject(report.stages) ? report.stages : {};
  if (!isObject(report.stages)) problems.push('stages is missing or not an object');
  for (const [stage, expected] of Object.entries(STAGES)) {
    const entry = isObject(stages[stage]) ? stages[stage] : {};
    expectNumber(`stages.${stage}.count`, entry.count, expected.count);
    expectNumber(`stages.${stage}.amount`, entry.amount, expected.amount);
  }
  const stray = Object.keys(stages).filter((stage) => !Object.hasOwn(STAGES, stage));
  if (stray.length > 0) {
    total += stray.length;
    problems.push(`stages has unexpected keys ${stray.map((stage) => JSON.stringify(stage)).join(', ')}`);
  }
  expectNumber('open_amount', report.open_amount, OPEN_AMOUNT);
  expectNumber('weighted_forecast', report.weighted_forecast, WEIGHTED_FORECAST);

  if (problems.length === 0) finish(1, 'all stage totals, open_amount and weighted_forecast are correct', true);
  const shown = problems.slice(0, 6).join('; ');
  const more = problems.length > 6 ? `; and ${problems.length - 6} more` : '';
  finish(right / total, `${right} of ${total} values correct. ${shown}${more}`, false);
}

try {
  main();
} catch (error) {
  finish(0, `check crashed: ${error instanceof Error ? error.message : String(error)}`, false);
}
