/**
 * Scores conflicts.json against the 9 conflicting pairs. A pair is identified by its two
 * appointment ids; finding it earns 0.4, and the right staff spelling (0.2), date (0.1),
 * overlap_minutes (0.2) and ascending id order (0.1) earn the rest. Pairs that are not
 * conflicts, and duplicates, count against the score.
 */
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'conflicts.json';

interface Pair {
  staff: string;
  date: string;
  ids: [string, string];
  overlap: number;
}

const EXPECTED: Pair[] = [
  { staff: 'Jordan Lee', date: '2026-12-01', ids: ['A102', 'A107'], overlap: 30 },
  { staff: 'Jordan Lee', date: '2026-12-01', ids: ['A104', 'A116'], overlap: 30 },
  { staff: 'Jordan Lee', date: '2026-12-01', ids: ['A104', 'A119'], overlap: 30 },
  { staff: 'Maya Ortiz', date: '2026-12-02', ids: ['A114', 'A120'], overlap: 15 },
  { staff: 'Maya Ortiz', date: '2026-12-03', ids: ['A108', 'A117'], overlap: 30 },
  { staff: 'Theo Grant', date: '2026-12-01', ids: ['A103', 'A109'], overlap: 50 },
  { staff: 'Theo Grant', date: '2026-12-01', ids: ['A103', 'A112'], overlap: 20 },
  { staff: 'Theo Grant', date: '2026-12-01', ids: ['A109', 'A112'], overlap: 20 },
  { staff: 'Theo Grant', date: '2026-12-03', ids: ['A106', 'A118'], overlap: 15 },
];

function finish(score: number, details: string, passed: boolean): never {
  const value = passed ? 1 : Math.min(0.999, Math.max(0, Math.round(score * 1000) / 1000));
  console.log(JSON.stringify({ score: value, details }));
  process.exit(passed ? 0 : 1);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function main(): void {
  if (!existsSync(FILE)) finish(0, `${FILE} was not written`, false);
  let output: unknown;
  try {
    output = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (error) {
    finish(0, `${FILE} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, false);
  }
  if (!isObject(output) || !Array.isArray(output.conflicts)) {
    finish(0, `${FILE} must be an object with a conflicts array`, false);
  }

  const expectedByKey = new Map(EXPECTED.map((pair) => [[...pair.ids].sort().join('+'), pair]));
  const credit = new Map<string, number>();
  const problems: string[] = [];
  const strays: string[] = [];
  for (const entry of output.conflicts as unknown[]) {
    const ids = isObject(entry) && Array.isArray(entry.appointment_ids) ? entry.appointment_ids.map(String) : [];
    if (!isObject(entry) || ids.length !== 2) {
      strays.push('an entry without exactly two appointment_ids');
      continue;
    }
    const key = [...ids].sort().join('+');
    const expected = expectedByKey.get(key);
    if (!expected || credit.has(key)) {
      strays.push(expected ? `${key} (listed twice)` : key);
      continue;
    }
    let points = 0.4;
    const wrong: string[] = [];
    if (entry.staff === expected.staff) points += 0.2;
    else wrong.push(`staff ${JSON.stringify(entry.staff)} should be "${expected.staff}"`);
    if (entry.date === expected.date) points += 0.1;
    else wrong.push(`date ${JSON.stringify(entry.date)} should be "${expected.date}"`);
    if (entry.overlap_minutes === expected.overlap) points += 0.2;
    else wrong.push(`overlap_minutes ${JSON.stringify(entry.overlap_minutes)} should be ${expected.overlap}`);
    if (ids[0] < ids[1]) points += 0.1;
    else wrong.push('appointment_ids should be in ascending order');
    if (wrong.length > 0) problems.push(`${key}: ${wrong.join(', ')}`);
    credit.set(key, points);
  }

  const missing = [...expectedByKey.keys()].filter((key) => !credit.has(key));
  const earned = [...credit.values()].reduce((sum, points) => sum + points, 0);
  const total = EXPECTED.length;
  if (missing.length === 0 && strays.length === 0 && problems.length === 0) {
    finish(1, `all ${total} conflicting pairs are correct`, true);
  }
  const parts: string[] = [];
  if (missing.length > 0) parts.push(`missing pairs: ${missing.join(', ')}`);
  if (strays.length > 0) parts.push(`pairs that are not conflicts: ${strays.slice(0, 6).join(', ')}`);
  parts.push(...problems.slice(0, 4));
  finish(
    earned / (total + strays.length),
    `${total - missing.length} of ${total} pairs found, ${strays.length} wrong. ${parts.join('; ')}`,
    false,
  );
}

try {
  main();
} catch (error) {
  finish(0, `check crashed: ${error instanceof Error ? error.message : String(error)}`, false);
}
