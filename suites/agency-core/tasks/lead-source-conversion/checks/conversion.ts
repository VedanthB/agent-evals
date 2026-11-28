/**
 * Scores source_conversion.csv. 85% of the score is the share of sources whose leads, won,
 * conversion_rate and revenue are right (fields earn partial credit); 15% is the row order.
 * Numbers are compared as numbers, so 60 and 60.0 are both fine.
 */
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'source_conversion.csv';
const HEADER = ['source', 'leads', 'won', 'conversion_rate', 'revenue'];

/** In the required order: conversion_rate high to low, ties by source name. */
const EXPECTED: { source: string; leads: number; won: number; rate: number; revenue: number }[] = [
  { source: 'referral', leads: 5, won: 3, rate: 60.0, revenue: 5200 },
  { source: 'email_campaign', leads: 3, won: 1, rate: 33.3, revenue: 620 },
  { source: 'website_form', leads: 6, won: 2, rate: 33.3, revenue: 1880.5 },
  { source: 'paid_search', leads: 9, won: 2, rate: 22.2, revenue: 3475.25 },
  { source: 'paid_social', leads: 8, won: 1, rate: 12.5, revenue: 890 },
  { source: 'unknown', leads: 2, won: 0, rate: 0.0, revenue: 0 },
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

/** A plain decimal number, or NaN; rejects blanks, percent signs and currency symbols. */
function toNumber(text: string): number {
  return /^-?\d+(\.\d+)?$/.test(text.trim()) ? Number(text.trim()) : Number.NaN;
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
  const rows = table.slice(1).map((cells) => columns.map((i) => cells[i] ?? ''));

  const problems: string[] = [];
  const bySource = new Map<string, string[]>();
  let strays = 0;
  for (const row of rows) {
    if (bySource.has(row[0]) || !EXPECTED.some((item) => item.source === row[0])) {
      strays += 1;
      problems.push(bySource.has(row[0]) ? `source "${row[0]}" appears twice` : `unexpected source "${row[0]}"`);
    } else {
      bySource.set(row[0], row);
    }
  }

  let rowCredit = 0;
  for (const item of EXPECTED) {
    const row = bySource.get(item.source);
    if (!row) {
      problems.push(`${item.source} is missing`);
      continue;
    }
    const checks: [string, number, number, number][] = [
      ['leads', toNumber(row[1]), item.leads, 0],
      ['won', toNumber(row[2]), item.won, 0],
      ['conversion_rate', toNumber(row[3]), item.rate, 0.001],
      ['revenue', toNumber(row[4]), item.revenue, 0.005],
    ];
    const wrong = checks.filter(([, actual, expected, tolerance]) => !(Math.abs(actual - expected) <= tolerance));
    rowCredit += (checks.length - wrong.length) / checks.length;
    for (const [column, , expected] of wrong) {
      problems.push(`${item.source} ${column} is "${row[HEADER.indexOf(column)]}", expected ${expected}`);
    }
  }

  const expectedOrder = EXPECTED.map((item) => item.source).join(',');
  const orderRight = rows.map((row) => row[0]).join(',') === expectedOrder;
  if (!orderRight && strays === 0 && bySource.size === EXPECTED.length) {
    problems.push(`rows are not in the required order (${expectedOrder})`);
  }
  if (!headerExact) problems.unshift(`header should be exactly ${HEADER.join(',')}`);

  if (problems.length === 0) finish(1, `all ${EXPECTED.length} sources are correct and in order`, true);
  const rowsPart = rowCredit / (EXPECTED.length + strays);
  const score = (0.85 * rowsPart + 0.15 * (orderRight ? 1 : 0)) * (headerExact ? 1 : 0.9);
  const shown = problems.slice(0, 6).join('; ');
  const more = problems.length > 6 ? `; and ${problems.length - 6} more` : '';
  finish(score, `${shown}${more}`, false);
}

try {
  main();
} catch (error) {
  finish(0, `check crashed: ${error instanceof Error ? error.message : String(error)}`, false);
}
