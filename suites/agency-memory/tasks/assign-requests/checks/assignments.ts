// Scores assignments.csv: each request goes to a stylist who does the service, works that weekday,
// and can finish inside the opening hours in force from 2026-10-01, or to "none".
// Q14 (women's cut, Friday) may go to Marco Diaz or Ava Brooks; every other row has one answer.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'assignments.csv';
const EXPECTED: Record<string, string[]> = {
  Q01: ['ava'], // blowout, Tue
  Q02: ['none'], // root color on a Thursday: Lena does not work Thu
  Q03: ['marco'], // men's cut, Wed 17:00-17:30
  Q04: ['ava'], // women's cut on a Tuesday: Marco works Wed-Sat
  Q05: ['marco'], // kids cut, Sat 13:00-13:30
  Q06: ['none'], // blowout Sat 13:30 would end 14:15, after the 14:00 close
  Q07: ['lena'], // full balayage Fri 13:00-16:00
  Q08: ['none'], // full balayage Fri 15:00 would end 18:00, after the 17:00 close
  Q09: ['none'], // Thu 09:30 is before the 10:00 opening
  Q10: ['lena'], // balayage refresh, Wed 23 Dec 16:00-17:15
  Q11: ['none'], // 26 Dec, holiday closure
  Q12: ['none'], // 19 Jan, staff training
  Q13: ['none'], // blowout on a Wednesday: Ava does not work Wed
  Q14: ['marco', 'ava'], // women's cut, Fri 10:00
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

/** Maps a cell to lena, marco, ava or none; anything else is returned as written. */
function stylist(value: string): string {
  const v = value.trim().toLowerCase();
  if (['none', 'unassigned', 'n/a', '-', ''].includes(v)) return 'none';
  const names = ['lena', 'marco', 'ava'].filter((n) => new RegExp(`\\b${n}\\b`).test(v));
  return names.length === 1 ? names[0] : v;
}

function main(): void {
  const table = readTable(FILE, ['request_id', 'stylist']);
  if (typeof table === 'string') return report(0, table, false);
  const byId = new Map(table.map((r) => [r.request_id.toUpperCase(), r]));
  const wrong: string[] = [];
  let correct = 0;
  for (const [id, allowed] of Object.entries(EXPECTED)) {
    const row = byId.get(id);
    if (!row) {
      wrong.push(`${id} missing`);
      continue;
    }
    if (allowed.includes(stylist(row.stylist))) correct += 1;
    else wrong.push(`${id} is ${JSON.stringify(row.stylist)}, expected ${allowed.join(' or ')}`);
  }
  const total = Object.keys(EXPECTED).length;
  const pass = correct === total;
  report(
    correct / total,
    pass
      ? `all ${total} requests assigned correctly`
      : `${correct}/${total} correct; ${wrong.join('; ')}`,
    pass,
  );
}

main();
