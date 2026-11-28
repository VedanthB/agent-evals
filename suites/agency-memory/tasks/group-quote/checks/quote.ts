// Scores quote.json for the bridal party: one line per party.csv row at current prices, a total of
// $917 and a deposit of $230 (25% of 917 is 229.25, rounded up to the whole dollar because the
// booking is $200 or more). The superseded policy has no deposit; superseded prices give 885 / 222.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'quote.json';
const PRICES: Record<string, number> = {
  fullbalayage: 265,
  bridalupdo: 120,
  balayagerefresh: 140,
  blowout: 55,
  womenscut: 85,
  menscut: 45,
  kidscut: 32,
};
// The services in party.csv, as service keys.
const PARTY = [
  'fullbalayage',
  'bridalupdo',
  'balayagerefresh',
  'blowout',
  'womenscut',
  'blowout',
  'bridalupdo',
  'menscut',
  'kidscut',
];
const TOTAL = 917;
const DEPOSIT = 230;

function report(score: number, details: string, pass: boolean): void {
  console.log(JSON.stringify({ score: Number(score.toFixed(3)), details }));
  process.exitCode = pass ? 0 : 1;
}

function serviceKey(name: unknown): string {
  return String(name ?? '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z]/g, '');
}

function amount(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '')
    return Number(value.replace(/[$,\s]|usd/gi, ''));
  return Number.NaN;
}

function main(): void {
  if (!existsSync(FILE)) return report(0, `${FILE} not found`, false);
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (error) {
    return report(0, `${FILE} is not valid JSON: ${(error as Error).message}`, false);
  }
  const quote = (data ?? {}) as Record<string, unknown>;
  const problems: string[] = [];

  const lines = Array.isArray(quote.lines) ? (quote.lines as Record<string, unknown>[]) : [];
  const remaining = [...PARTY];
  let goodLines = 0;
  for (const line of lines) {
    const key = serviceKey(line?.service);
    const index = remaining.indexOf(key);
    if (index === -1) {
      problems.push(`unexpected line ${JSON.stringify(line?.service ?? null)}`);
      continue;
    }
    remaining.splice(index, 1);
    const price = amount(line.price);
    if (Math.abs(price - PRICES[key]) <= 0.01) goodLines += 1;
    else
      problems.push(
        `${String(line.service)} priced ${JSON.stringify(line.price)}, expected ${PRICES[key]}`,
      );
  }
  if (remaining.length > 0) problems.push(`missing line(s) for ${remaining.join(', ')}`);

  const total = amount(quote.total);
  const totalOk = Math.abs(total - TOTAL) <= 0.01;
  if (!totalOk) problems.push(`total is ${JSON.stringify(quote.total ?? null)}, expected ${TOTAL}`);
  const deposit = amount(quote.deposit);
  const depositOk = Math.abs(deposit - DEPOSIT) <= 0.01;
  if (!depositOk)
    problems.push(`deposit is ${JSON.stringify(quote.deposit ?? null)}, expected ${DEPOSIT}`);

  const score = 0.4 * (goodLines / PARTY.length) + (totalOk ? 0.3 : 0) + (depositOk ? 0.3 : 0);
  const pass = problems.length === 0;
  report(
    score,
    pass ? 'all 9 lines, the $917 total and the $230 deposit are correct' : problems.join('; '),
    pass,
  );
}

main();
