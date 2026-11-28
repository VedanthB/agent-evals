/**
 * Scores lead_summary.json on six equal parts: total_leads, by_status, by_source, hot_leads,
 * hot_budget_total, and having exactly the five requested keys. Counts maps and the hot list
 * earn partial credit for the entries they get right.
 */
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'lead_summary.json';
const KEYS = ['total_leads', 'by_status', 'by_source', 'hot_leads', 'hot_budget_total'];
const TOTAL_LEADS = 14;
const BY_STATUS: Record<string, number> = { new: 3, contacted: 3, qualified: 6, lost: 2 };
const BY_SOURCE: Record<string, number> = { website: 4, referral: 3, paid_search: 4, paid_social: 3 };
const HOT_LEADS = ['L-1003', 'L-1006', 'L-1009', 'L-1014'];
const HOT_BUDGET_TOTAL = 17300;

function finish(score: number, details: string, passed: boolean): never {
  const value = passed ? 1 : Math.min(0.999, Math.max(0, Math.round(score * 1000) / 1000));
  console.log(JSON.stringify({ score: value, details }));
  process.exit(passed ? 0 : 1);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Share of expected entries that match, reduced by entries that should not be there. */
function scoreCounts(label: string, actual: unknown, expected: Record<string, number>, problems: string[]): number {
  if (!isObject(actual)) {
    problems.push(`${label} is missing or not an object`);
    return 0;
  }
  const wrong = Object.keys(expected).filter((key) => actual[key] !== expected[key]);
  const extra = Object.keys(actual).filter((key) => !Object.hasOwn(expected, key));
  for (const key of wrong) problems.push(`${label}.${key} is ${JSON.stringify(actual[key])}, expected ${expected[key]}`);
  if (extra.length > 0) problems.push(`${label} has unexpected keys ${extra.join(', ')}`);
  const total = Object.keys(expected).length;
  return (total - wrong.length) / (total + extra.length);
}

function scoreHot(actual: unknown, problems: string[]): number {
  if (!Array.isArray(actual)) {
    problems.push('hot_leads is missing or not an array');
    return 0;
  }
  if (JSON.stringify(actual) === JSON.stringify(HOT_LEADS)) return 1;
  const given = new Set(actual.map((item) => String(item)));
  const shared = HOT_LEADS.filter((id) => given.has(id)).length;
  const union = new Set([...HOT_LEADS, ...given]).size;
  problems.push(`hot_leads is ${JSON.stringify(actual)}, expected ${JSON.stringify(HOT_LEADS)}`);
  return (shared / union) * 0.8;
}

function main(): void {
  if (!existsSync(FILE)) finish(0, `${FILE} was not written`, false);
  let summary: unknown;
  try {
    summary = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (error) {
    finish(0, `${FILE} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, false);
  }
  if (!isObject(summary)) finish(0, `${FILE} must hold a JSON object`, false);

  const problems: string[] = [];
  const parts: number[] = [];

  parts.push(summary.total_leads === TOTAL_LEADS ? 1 : 0);
  if (summary.total_leads !== TOTAL_LEADS) {
    problems.push(`total_leads is ${JSON.stringify(summary.total_leads)}, expected ${TOTAL_LEADS}`);
  }
  parts.push(scoreCounts('by_status', summary.by_status, BY_STATUS, problems));
  parts.push(scoreCounts('by_source', summary.by_source, BY_SOURCE, problems));
  parts.push(scoreHot(summary.hot_leads, problems));
  const budget = summary.hot_budget_total;
  const budgetRight = typeof budget === 'number' && Math.abs(budget - HOT_BUDGET_TOTAL) <= 0.01;
  parts.push(budgetRight ? 1 : 0);
  if (!budgetRight) problems.push(`hot_budget_total is ${JSON.stringify(budget)}, expected ${HOT_BUDGET_TOTAL}`);
  const extraKeys = Object.keys(summary).filter((key) => !KEYS.includes(key));
  parts.push(extraKeys.length === 0 ? 1 : 0);
  if (extraKeys.length > 0) problems.push(`unexpected top-level keys: ${extraKeys.join(', ')}`);

  if (problems.length === 0) finish(1, 'all five summary values are correct', true);
  const score = parts.reduce((sum, part) => sum + part, 0) / parts.length;
  finish(score, problems.slice(0, 6).join('; '), false);
}

try {
  main();
} catch (error) {
  finish(0, `check crashed: ${error instanceof Error ? error.message : String(error)}`, false);
}
