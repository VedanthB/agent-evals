// Scores the problem code given for each booking that cannot stand, using the precedence the
// prompt sets: closed, stylist-day, skill, hours, buffer. Score is the share of the 11 expected
// bookings flagged with the right code.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'conflicts.csv';
const EXPECTED: Record<string, string> = {
  K02: 'buffer', // Ava's 10:00 blowout ends 10:45; 11:00 leaves 15 min, not 20
  K03: 'hours', // Tue 09:00, opening is 10:00
  K05: 'hours', // Fri full balayage 14:30-17:30, closing is 17:00
  K07: 'hours', // Sat 15:00, closing is 14:00
  K08: 'closed', // Sunday
  K09: 'skill', // Marco does not do color
  K10: 'stylist-day', // Lena does not work Thursdays
  K14: 'closed', // 26 Dec, holidays
  K15: 'closed', // 31 Dec, holidays
  K17: 'closed', // 19 Jan, staff training
  K20: 'hours', // Fri blowout 16:30-17:15, closing is 17:00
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

function main(): void {
  const table = readTable(FILE, ['booking_id', 'problem']);
  if (typeof table === 'string') return report(0, table, false);
  const byId = new Map(
    table.map((r) => [
      r.booking_id.toUpperCase(),
      r.problem
        .trim()
        .toLowerCase()
        .replace(/[\s_]+/g, '-'),
    ]),
  );
  const wrong: string[] = [];
  let correct = 0;
  for (const [id, want] of Object.entries(EXPECTED)) {
    const got = byId.get(id);
    if (got === want) correct += 1;
    else
      wrong.push(
        got === undefined
          ? `${id} not flagged (expected ${want})`
          : `${id} is ${JSON.stringify(got)}, expected ${want}`,
      );
  }
  const total = Object.keys(EXPECTED).length;
  const pass = correct === total;
  report(
    correct / total,
    pass
      ? 'every flagged booking has the right problem code'
      : `${correct}/${total} correct; ${wrong.join('; ')}`,
    pass,
  );
}

main();
