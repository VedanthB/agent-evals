// Scores which bookings conflicts.csv flags. Eleven bookings cannot stand under the current facts;
// the other nine are fine, including three that end exactly at closing (K04, K06, K19).
// Score is the F1 of the flagged set; a pass needs the exact set.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'conflicts.csv';
const EXPECTED = new Set([
  'K02',
  'K03',
  'K05',
  'K07',
  'K08',
  'K09',
  'K10',
  'K14',
  'K15',
  'K17',
  'K20',
]);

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

function main(): void {
  const table = readTable(FILE, ['booking_id', 'problem']);
  if (typeof table === 'string') return report(0, table, false);
  const flagged = new Set(table.map((r) => r.booking_id.toUpperCase()).filter((id) => id !== ''));
  const missed = [...EXPECTED].filter((id) => !flagged.has(id));
  const extra = [...flagged].filter((id) => !EXPECTED.has(id));
  const hits = EXPECTED.size - missed.length;
  const precision = flagged.size === 0 ? 0 : hits / flagged.size;
  const recall = hits / EXPECTED.size;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const problems: string[] = [];
  if (missed.length > 0) problems.push(`missed ${missed.join(', ')}`);
  if (extra.length > 0) problems.push(`wrongly flagged ${extra.join(', ')}`);
  const pass = problems.length === 0;
  report(
    f1,
    pass ? 'flagged exactly the 11 bookings that cannot stand' : problems.join('; '),
    pass,
  );
}

main();
