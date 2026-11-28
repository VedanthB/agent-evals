/**
 * Scores contacts_clean.csv: exactly the 17 merged contacts below, any row order, exact header.
 * Partial credit is the share of expected contacts written exactly right.
 */
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'contacts_clean.csv';
const HEADER = ['first_name', 'last_name', 'email', 'phone', 'created_at'];

const EXPECTED: string[][] = [
  ['Maria', 'Lopez', 'maria.lopez@example.com', '3125550142', '2026-01-05 09:14'],
  ['James', 'Okafor', 'jokafor@example.com', '7735550108', '2026-01-08 11:02'],
  ['Dana', 'Kim', 'dana.kim@example.com', '4155550177', '2026-01-12 08:30'],
  ['Chris', 'Park', 'chris.park@example.com', '2065550131', '2026-01-15 12:00'],
  ['Luis', 'Herrera', '', '6175550119', '2026-01-20 10:10'],
  ['Amara', 'Singh', '', '6175550126', '2026-01-22 14:30'],
  ['Grace', 'Whitfield', 'grace@whitfieldbakery.test', '', '2026-01-25 15:20'],
  ['Tom', 'Brennan', 'tom.brennan@example.com', '', '2026-01-26 09:05'],
  ['Noah', 'Fischer', 'noah@brightsmiles.test', '3125550107', '2026-01-30 10:00'],
  ['Priya', 'Natarajan', 'priya.n@example.com', '3125550150', '2026-02-01 08:00'],
  ['Chris', 'Park', 'cpark@example.test', '5035550164', '2026-02-03 09:45'],
  ['Ken', 'Watanabe', 'ken.w@example.com', '3125550188', '2026-02-05 11:11'],
  ['Olivia', 'Grant', 'olivia.grant@example.com', '4045550102', '2026-02-08 10:00'],
  ['Ben', 'Adeyemi', 'ben@adeyemiauto.test', '4045550113', '2026-02-09 16:25'],
  ['Sofia', 'Rossi', 'sofia.rossi@example.com', '3055550171', '2026-02-12 12:12'],
  ['Hannah', 'Becker', '', '7205550144', '2026-02-18 09:30'],
  ['Mary Ann', 'Doyle', 'maryann.doyle@example.com', '7205550190', '2026-02-22 13:00'],
];

function finish(score: number, details: string, passed: boolean): never {
  const value = passed ? 1 : Math.min(0.999, Math.max(0, Math.round(score * 1000) / 1000));
  console.log(JSON.stringify({ score: value, details }));
  process.exit(passed ? 0 : 1);
}

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF, optional BOM. */
function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => !(cells.length === 1 && cells[0].trim() === ''));
}

const show = (row: string[]): string => `"${row.join(',')}"`;
const key = (row: string[]): string => row.join('\u0001');

/** Explains what is wrong with an expected contact, using the closest written row. */
function explain(expected: string[], candidates: string[][]): string {
  const near =
    candidates.find((row) => row[4] === expected[4]) ??
    candidates.find((row) => expected[2] !== '' && row[2] === expected[2]) ??
    candidates.find((row) => expected[3] !== '' && row[3] === expected[3]);
  const name = `${expected[0]} ${expected[1]} (${expected[4]})`;
  if (!near) return `${name} is missing`;
  const diffs = HEADER.flatMap((column, i) =>
    near[i] === expected[i] ? [] : [`${column} is "${near[i]}", expected "${expected[i]}"`],
  );
  return `${name}: ${diffs.join(', ')}`;
}

function main(): void {
  if (!existsSync(FILE)) finish(0, `${FILE} was not written`, false);
  const table = parseCsv(readFileSync(FILE, 'utf8'));
  if (table.length === 0) finish(0, `${FILE} is empty`, false);

  const header = table[0].map((cell) => cell.trim());
  const columns = HEADER.map((name) => header.indexOf(name));
  const absent = HEADER.filter((_, i) => columns[i] < 0);
  if (absent.length > 0) {
    finish(0, `${FILE} has no ${absent.join(', ')} column; header is ${show(table[0])}`, false);
  }
  const headerExact = table[0].join(',') === HEADER.join(',');
  const rows = table.slice(1).map((cells) => columns.map((i) => cells[i] ?? ''));

  const open = new Set(EXPECTED.map(key));
  const extras: string[][] = [];
  for (const row of rows) {
    if (open.has(key(row))) open.delete(key(row));
    else extras.push(row);
  }
  const missing = EXPECTED.filter((row) => open.has(key(row)));
  const matched = EXPECTED.length - missing.length;
  const passed = headerExact && missing.length === 0 && extras.length === 0;
  if (passed) finish(1, `all ${EXPECTED.length} contacts are correct`, true);

  const problems: string[] = [];
  if (!headerExact) problems.push(`header should be exactly ${HEADER.join(',')}`);
  problems.push(...missing.slice(0, 5).map((row) => explain(row, extras)));
  if (missing.length > 5) problems.push(`${missing.length - 5} more expected contacts are wrong`);
  if (extras.length > 0) {
    problems.push(`${extras.length} row(s) match no contact, e.g. ${extras.slice(0, 2).map(show).join(' and ')}`);
  }
  const score = (matched / Math.max(EXPECTED.length, rows.length)) * (headerExact ? 1 : 0.9);
  finish(
    score,
    `${matched} of ${EXPECTED.length} contacts correct in ${rows.length} data rows. ${problems.join('; ')}`,
    false,
  );
}

try {
  main();
} catch (error) {
  finish(0, `check crashed: ${error instanceof Error ? error.message : String(error)}`, false);
}
