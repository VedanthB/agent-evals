// Scores the received_local column of leads_local.csv: UTC converted to America/Denver.
// Leads before 2026-11-01 08:00Z are on MDT (UTC-6), later ones on MST (UTC-7).
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'leads_local.csv';
const EXPECTED: Record<string, string> = {
  L01: '2026-10-27 09:20',
  L02: '2026-10-30 09:45',
  L03: '2026-10-31 15:30',
  L04: '2026-11-01 10:40',
  L05: '2026-11-03 18:30',
  L06: '2026-11-06 16:40',
  L07: '2026-11-06 17:30',
  L08: '2026-11-14 10:15',
  L09: '2026-11-14 14:45',
  L10: '2026-11-19 09:50',
  L11: '2026-11-20 19:10',
  L12: '2026-11-25 12:05',
  L13: '2026-11-27 09:20',
};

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

/** Accepts YYYY-MM-DD HH:MM or YYYY-MM-DDTHH:MM, optional :00 seconds, optional offset. */
function normalise(value: string): string {
  const m = value.match(
    /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})(?::00)?(?:\s*(?:[+-]\d{2}:?\d{2}|MST|MDT))?$/i,
  );
  return m ? `${m[1]} ${m[2].padStart(2, '0')}:${m[3]}` : value;
}

function main(): void {
  const table = readTable(FILE, ['lead_id', 'received_local']);
  if (typeof table === 'string') return report(0, table, false);
  const byId = new Map(table.map((r) => [r.lead_id.toUpperCase(), r]));
  const wrong: string[] = [];
  let correct = 0;
  for (const [id, want] of Object.entries(EXPECTED)) {
    const row = byId.get(id);
    if (!row) wrong.push(`${id} missing`);
    else if (normalise(row.received_local) === want) correct += 1;
    else wrong.push(`${id} is ${JSON.stringify(row.received_local)}, expected ${want}`);
  }
  const total = Object.keys(EXPECTED).length;
  const pass = correct === total;
  report(
    correct / total,
    pass ? `all ${total} local times correct` : `${correct}/${total} correct; ${wrong.join('; ')}`,
    pass,
  );
}

main();
