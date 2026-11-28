// Scores slots.json: the two earliest bookable full-balayage starts, in salon local time.
// Expected: Lena Park (the only colorist). Fri 4 Dec 11:00 (her 09:00 root color ends 10:30, plus
// the 20 min buffer; 3 h ends 14:00, 20 min before her 14:30 booking). Saturday 10:00-14:00 cannot
// fit 3 h around her 11:00-12:30 booking, Sun and Mon are closed, so next is Tue 8 Dec 13:00.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'slots.json';
const EXPECTED = ['2026-12-04T11:00', '2026-12-08T13:00'];

function report(score: number, details: string, pass: boolean): void {
  console.log(JSON.stringify({ score: Number(score.toFixed(3)), details }));
  process.exitCode = pass ? 0 : 1;
}

/** Accepts YYYY-MM-DDTHH:MM or YYYY-MM-DD HH:MM, optional :00 seconds, optional -07:00 offset. */
function normalise(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = value
    .trim()
    .match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})(?::00(?:\.0+)?)?(?:-07:00)?$/);
  if (!m) return null;
  return `${m[1]}T${m[2].padStart(2, '0')}:${m[3]}`;
}

function main(): void {
  if (!existsSync(FILE)) return report(0, `${FILE} not found`, false);
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (error) {
    return report(0, `${FILE} is not valid JSON: ${(error as Error).message}`, false);
  }
  const record = (data ?? {}) as Record<string, unknown>;
  const problems: string[] = [];

  const slots = Array.isArray(record.slots) ? record.slots : [];
  if (slots.length !== 2) problems.push(`expected exactly 2 slots, got ${slots.length}`);
  const got = slots.map(normalise);
  let correct = 0;
  EXPECTED.forEach((want, i) => {
    if (got[i] === want) correct += 1;
    else problems.push(`slot ${i + 1} is ${JSON.stringify(slots[i] ?? null)}, expected ${want}`);
  });

  const stylist = typeof record.stylist === 'string' ? record.stylist : '';
  const stylistOk = /\blena\b/i.test(stylist) && !/marco|ava/i.test(stylist);
  if (!stylistOk) problems.push(`stylist is ${JSON.stringify(stylist)}, expected Lena Park`);

  const score = (correct / 2) * 0.8 + (stylistOk ? 0.2 : 0);
  const pass = problems.length === 0;
  report(score, pass ? 'both slots and the stylist are correct' : problems.join('; '), pass);
}

main();
