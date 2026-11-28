/**
 * Scores phones_e164.csv: one row per contact with the expected e164, extension and status.
 * Rows are matched by contact_id in any order. Partial credit is the share of contacts whose
 * row is exactly right; duplicate or unknown rows count against it.
 */
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'phones_e164.csv';
const HEADER = ['contact_id', 'e164', 'extension', 'status'];

/** contact_id -> [e164, extension, status] */
const EXPECTED: Record<string, [string, string, string]> = {
  C001: ['+13125550142', '', 'ok'],
  C002: ['+13125550157', '', 'ok'],
  C003: ['+17735550108', '', 'ok'],
  C004: ['+14155550177', '', 'ok'],
  C005: ['+14165550199', '', 'ok'],
  C006: ['+16045550123', '204', 'ok'],
  C007: ['+442079460018', '', 'ok'],
  C008: ['+447700900123', '', 'ok'],
  C009: ['+442079460957', '', 'ok'],
  C010: ['+441134960321', '', 'ok'],
  C011: ['+61255501234', '', 'ok'],
  C012: ['+61491570156', '', 'ok'],
  C013: ['+12065550131', '', 'ok'],
  C014: ['', '', 'invalid'],
  C015: ['', '', 'invalid'],
  C016: ['', '', 'invalid'],
  C017: ['', '', 'invalid'],
  C018: ['', '', 'invalid'],
  C019: ['+13125550188', '12', 'ok'],
  C020: ['+61355504321', '', 'ok'],
  C021: ['+19055550110', '', 'ok'],
  C022: ['+447700900456', '', 'ok'],
  C023: ['+447700900789', '33', 'ok'],
  C024: ['', '', 'invalid'],
};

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

function main(): void {
  if (!existsSync(FILE)) finish(0, `${FILE} was not written`, false);
  const table = parseCsv(readFileSync(FILE, 'utf8'));
  if (table.length === 0) finish(0, `${FILE} is empty`, false);

  const header = table[0].map((cell) => cell.trim());
  const columns = HEADER.map((name) => header.indexOf(name));
  const absent = HEADER.filter((_, i) => columns[i] < 0);
  if (absent.length > 0) finish(0, `${FILE} has no ${absent.join(', ')} column`, false);
  const headerExact = table[0].join(',') === HEADER.join(',');

  const seen = new Map<string, string[]>();
  const problems: string[] = [];
  let strays = 0;
  for (const cells of table.slice(1)) {
    const [id, e164, extension, status] = columns.map((i) => cells[i] ?? '');
    if (!Object.hasOwn(EXPECTED, id) || seen.has(id)) {
      strays += 1;
      problems.push(Object.hasOwn(EXPECTED, id) ? `${id} appears more than once` : `unexpected contact_id "${id}"`);
      continue;
    }
    seen.set(id, [e164, extension, status]);
  }

  let right = 0;
  for (const [id, expected] of Object.entries(EXPECTED)) {
    const actual = seen.get(id);
    if (!actual) {
      problems.push(`${id} is missing`);
    } else if (actual.join('|') === expected.join('|')) {
      right += 1;
    } else {
      const diffs = ['e164', 'extension', 'status'].flatMap((column, i) =>
        actual[i] === expected[i] ? [] : [`${column} "${actual[i]}" should be "${expected[i]}"`],
      );
      problems.push(`${id}: ${diffs.join(', ')}`);
    }
  }
  const total = Object.keys(EXPECTED).length;
  if (headerExact && right === total && strays === 0) finish(1, `all ${total} rows are correct`, true);

  if (!headerExact) problems.unshift(`header should be exactly ${HEADER.join(',')}`);
  const score = (right / (total + strays)) * (headerExact ? 1 : 0.9);
  const shown = problems.slice(0, 6).join('; ');
  const more = problems.length > 6 ? `; and ${problems.length - 6} more` : '';
  finish(score, `${right} of ${total} rows correct. ${shown}${more}`, false);
}

try {
  main();
} catch (error) {
  finish(0, `check crashed: ${error instanceof Error ? error.message : String(error)}`, false);
}
