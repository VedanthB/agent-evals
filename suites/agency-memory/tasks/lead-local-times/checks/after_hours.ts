// Scores the after_hours column of leads_local.csv against the hours in force from 2026-10-01:
// Tue-Thu 10:00-19:00, Fri 9:00-17:00, Sat 10:00-14:00, closed Sun and Mon.
// Six rows (L01, L03, L04, L07, L09, L10) flip to "no" under the superseded hours.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'leads_local.csv';
const EXPECTED: Record<string, boolean> = {
  L01: true, // Tue 09:20, before 10:00
  L02: false, // Fri 09:45 (MDT)
  L03: true, // Sat 15:30, after 14:00
  L04: true, // Sun, closed
  L05: false, // Tue 18:30 (the UTC date is Wednesday)
  L06: false, // Fri 16:40
  L07: true, // Fri 17:30, after 17:00
  L08: false, // Sat 10:15
  L09: true, // Sat 14:45
  L10: true, // Thu 09:50, before 10:00
  L11: true, // Fri 19:10
  L12: false, // Wed 12:05
  L13: false, // Fri 09:20, Friday opens at 9:00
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

function flag(value: string): boolean | null {
  const v = value.trim().toLowerCase();
  if (['yes', 'y', 'true', '1'].includes(v)) return true;
  if (['no', 'n', 'false', '0'].includes(v)) return false;
  return null;
}

function main(): void {
  const table = readTable(FILE, ['lead_id', 'after_hours']);
  if (typeof table === 'string') return report(0, table, false);
  const byId = new Map(table.map((r) => [r.lead_id.toUpperCase(), r]));
  const wrong: string[] = [];
  let correct = 0;
  for (const [id, want] of Object.entries(EXPECTED)) {
    const row = byId.get(id);
    const got = row ? flag(row.after_hours) : null;
    if (!row) wrong.push(`${id} missing`);
    else if (got === want) correct += 1;
    else wrong.push(`${id} is ${JSON.stringify(row.after_hours)}, expected ${want ? 'yes' : 'no'}`);
  }
  const total = Object.keys(EXPECTED).length;
  const pass = correct === total;
  report(
    correct / total,
    pass
      ? `all ${total} after-hours flags correct`
      : `${correct}/${total} correct; ${wrong.join('; ')}`,
    pass,
  );
}

main();
