/**
 * Scores commissions.json: month, four values for each of the five reps (net_sales,
 * commission, bonus, payout) and total_payout, 22 values in all. Partial credit is the share
 * that are right to the cent; reps who are not in sales.csv count against it.
 */
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'commissions.json';
const TOLERANCE = 0.01;
const FIELDS = ['net_sales', 'commission', 'bonus', 'payout'];

const REPS: Record<string, Record<string, number>> = {
  'Avery Chen': { net_sales: 16612.9, commission: 1029.03, bonus: 0, payout: 1029.03 },
  'Bianca Ruiz': { net_sales: 30950.75, commission: 2414.09, bonus: 500, payout: 2914.09 },
  'Marcus Hale': { net_sales: 45000, commission: 3000, bonus: 500, payout: 3500 },
  'Nina Patel': { net_sales: 0, commission: 0, bonus: 0, payout: 0 },
  'Owen Brooks': { net_sales: 0, commission: 0, bonus: 0, payout: 0 },
};
const TOTAL_PAYOUT = 7443.12;

function finish(score: number, details: string, passed: boolean): never {
  const value = passed ? 1 : Math.min(0.999, Math.max(0, Math.round(score * 1000) / 1000));
  console.log(JSON.stringify({ score: value, details }));
  process.exit(passed ? 0 : 1);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const close = (actual: unknown, expected: number): boolean =>
  typeof actual === 'number' && Math.abs(actual - expected) <= TOLERANCE;

function main(): void {
  if (!existsSync(FILE)) finish(0, `${FILE} was not written`, false);
  let output: unknown;
  try {
    output = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (error) {
    finish(0, `${FILE} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, false);
  }
  if (!isObject(output)) finish(0, `${FILE} must hold a JSON object`, false);

  const problems: string[] = [];
  let right = 0;
  let total = 0;

  total += 1;
  if (output.month === '2026-11') right += 1;
  else problems.push(`month is ${JSON.stringify(output.month)}, expected "2026-11"`);

  const reps = new Map<string, Record<string, unknown>>();
  let strays = 0;
  for (const entry of Array.isArray(output.reps) ? output.reps : []) {
    const name = isObject(entry) ? String(entry.rep) : '';
    if (!isObject(entry) || !Object.hasOwn(REPS, name) || reps.has(name)) {
      strays += 1;
      problems.push(reps.has(name) ? `${name} is listed twice` : `unexpected rep entry ${JSON.stringify(entry)}`.slice(0, 120));
    } else {
      reps.set(name, entry);
    }
  }
  if (!Array.isArray(output.reps)) problems.push('reps is missing or not an array');

  for (const [name, expected] of Object.entries(REPS)) {
    const entry = reps.get(name);
    total += FIELDS.length;
    if (!entry) {
      problems.push(`${name} is missing`);
      continue;
    }
    for (const field of FIELDS) {
      if (close(entry[field], expected[field])) right += 1;
      else problems.push(`${name} ${field} is ${JSON.stringify(entry[field])}, expected ${expected[field]}`);
    }
  }

  total += 1;
  if (close(output.total_payout, TOTAL_PAYOUT)) right += 1;
  else problems.push(`total_payout is ${JSON.stringify(output.total_payout)}, expected ${TOTAL_PAYOUT}`);

  if (problems.length === 0) finish(1, 'every rep and the total payout are correct', true);
  const shown = problems.slice(0, 6).join('; ');
  const more = problems.length > 6 ? `; and ${problems.length - 6} more` : '';
  finish(right / (total + strays * FIELDS.length), `${right} of ${total} values correct. ${shown}${more}`, false);
}

try {
  main();
} catch (error) {
  finish(0, `check crashed: ${error instanceof Error ? error.message : String(error)}`, false);
}
