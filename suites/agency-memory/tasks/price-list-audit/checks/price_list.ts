// Scores price_list_corrected.csv against the services and prices in force from 2026-11-01.
// The draft has five wrong rows: two prices from the superseded list (Women's cut $78, Root color
// $110), Full balayage copied from the look-alike Balayage refresh (75 min, $140), and wrong
// durations for Bridal updo and Keratin smoothing.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'price_list_corrected.csv';
const EXPECTED: { key: string; label: string; duration: number; price: number }[] = [
  { key: 'womenscut', label: "Women's cut", duration: 60, price: 85 },
  { key: 'menscut', label: "Men's cut", duration: 30, price: 45 },
  { key: 'kidscut', label: 'Kids cut (under 12)', duration: 30, price: 32 },
  { key: 'blowout', label: 'Blowout', duration: 45, price: 55 },
  { key: 'bridalupdo', label: 'Bridal updo', duration: 75, price: 120 },
  { key: 'rootcolor', label: 'Root color', duration: 90, price: 125 },
  { key: 'fullbalayage', label: 'Full balayage', duration: 180, price: 265 },
  { key: 'balayagerefresh', label: 'Balayage refresh', duration: 75, price: 140 },
  { key: 'keratinsmoothing', label: 'Keratin smoothing', duration: 150, price: 310 },
];

function report(score: number, details: string, pass: boolean): void {
  console.log(JSON.stringify({ score: Number(score.toFixed(3)), details }));
  process.exitCode = pass ? 0 : 1;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows;
}

function readTable(file: string, columns: string[]): Record<string, string>[] | string {
  if (!existsSync(file)) return `${file} not found`;
  const rows = parseCsv(readFileSync(file, 'utf8'));
  if (rows.length === 0) return `${file} is empty`;
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const missing = columns.filter((c) => !header.includes(c));
  if (missing.length > 0) return `${file} is missing column(s): ${missing.join(', ')}`;
  return rows.slice(1).map((r) => {
    const record: Record<string, string> = {};
    header.forEach((h, i) => (record[h] = (r[i] ?? '').trim()));
    return record;
  });
}

/** Lower-case letters only, so "Women's cut" and "Womens Cut" match; "Kids cut (under 12)" -> kidscut. */
function serviceKey(name: string): string {
  const key = name
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/colour/g, 'color')
    .replace(/[^a-z]/g, '');
  return key;
}

function amount(value: string): number {
  return Number(value.replace(/[$,\s]|min(ute)?s?/gi, ''));
}

function main(): void {
  const table = readTable(FILE, ['service', 'duration_min', 'price']);
  if (typeof table === 'string') return report(0, table, false);
  const problems: string[] = [];
  let correct = 0;
  const seen = new Map<string, Record<string, string>>();
  for (const row of table) {
    const key = serviceKey(row.service);
    if (!EXPECTED.some((e) => e.key === key))
      problems.push(`unexpected service ${JSON.stringify(row.service)}`);
    else if (seen.has(key)) problems.push(`${row.service} appears more than once`);
    else seen.set(key, row);
  }
  for (const want of EXPECTED) {
    const row = seen.get(want.key);
    if (!row) {
      problems.push(`${want.label} missing`);
      continue;
    }
    const duration = amount(row.duration_min);
    const price = amount(row.price);
    const issues: string[] = [];
    if (duration !== want.duration)
      issues.push(`duration ${row.duration_min} (expected ${want.duration})`);
    if (Math.abs(price - want.price) > 0.005)
      issues.push(`price ${row.price} (expected ${want.price})`);
    if (issues.length === 0) correct += 1;
    else problems.push(`${want.label}: ${issues.join(', ')}`);
  }
  const pass = problems.length === 0;
  report(
    correct / EXPECTED.length,
    pass
      ? 'all 9 services have the current duration and price'
      : `${correct}/9 rows correct; ${problems.join('; ')}`,
    pass,
  );
}

main();
