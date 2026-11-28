// Scores cancellation_fees.csv under the policy in force from 2026-10-01: free until 48 h before
// the start, 50% of the service price after that, 100% for a no-show. Starts are America/Denver
// (UTC-7 in November); cancellations are UTC. Hours before the start are noted per row.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'cancellation_fees.csv';
const EXPECTED: Record<string, number> = {
  C01: 0, // 50 h; 43 h if the time zone is ignored
  C02: 62.5, // 42 h, root color $125
  C03: 132.5, // 14.5 h, full balayage $265
  C04: 45, // no-show, men's cut $45
  C05: 0, // 75 h
  C06: 27.5, // 45.5 h, blowout $55
  C07: 0, // 53.5 h; 46.5 h if the time zone is ignored
  C08: 60, // 21 h, bridal updo $120
  C09: 70, // 30 h, balayage refresh $140 (not the $265 full balayage)
  C10: 42.5, // 20 h, women's cut $85 (not the superseded $78)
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
  const table = readTable(FILE, ['booking_id', 'fee']);
  if (typeof table === 'string') return report(0, table, false);
  const byId = new Map(table.map((r) => [r.booking_id.toUpperCase(), r]));
  const wrong: string[] = [];
  let correct = 0;
  for (const [id, want] of Object.entries(EXPECTED)) {
    const row = byId.get(id);
    if (!row) {
      wrong.push(`${id} missing`);
      continue;
    }
    const fee = Number(row.fee.replace(/[$,\s]/g, ''));
    if (row.fee !== '' && Number.isFinite(fee) && Math.abs(fee - want) <= 0.01) correct += 1;
    else wrong.push(`${id} is ${JSON.stringify(row.fee)}, expected ${want.toFixed(2)}`);
  }
  const total = Object.keys(EXPECTED).length;
  const pass = correct === total;
  report(
    correct / total,
    pass
      ? `all ${total} fees correct (total 440.00)`
      : `${correct}/${total} correct; ${wrong.join('; ')}`,
    pass,
  );
}

main();
