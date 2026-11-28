// Scores the dates in closure_notice.txt. Closures: Thu 24 Dec 2026 to Fri 1 Jan 2027, reopening
// Sat 2 Jan at 10:00; Tue 19 Jan 2027, reopening Wed 20 Jan at 10:00. Both reopenings are 10:00
// under the hours in force from 2026-10-01; the superseded hours (and last year's notice) say 9:00.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'closure_notice.txt';
const MONTHS: Record<number, string> = { 12: 'dec(?:ember)?', 1: 'jan(?:uary)?' };

function report(score: number, details: string, pass: boolean): void {
  console.log(JSON.stringify({ score: Number(score.toFixed(3)), details }));
  process.exitCode = pass ? 0 : 1;
}

/** "24 Dec", "24th December", "Dec 24", "December 24th", "2026-12-24" or "12/24/2026". */
function datePattern(year: number, month: number, day: number): RegExp {
  const mon = MONTHS[month];
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const ord = '(?:st|nd|rd|th)?';
  const forms = [
    `\\b${day}${ord}\\s+(?:of\\s+)?${mon}\\b`,
    `\\b${mon}\\.?\\s+${day}${ord}\\b`,
    `\\b${year}-${mm}-${dd}\\b`,
    `\\b0?${month}/0?${day}/(?:${year}|${String(year).slice(2)})\\b`,
  ];
  return new RegExp(forms.join('|'), 'i');
}

interface TimeToken {
  start: number;
  end: number;
  value: string;
}

/** Clock times such as 10:00, 9.00, 10am, 9 a.m., normalised to HH:MM on a 24-hour clock. */
function timeTokens(text: string): TimeToken[] {
  const re = /\b(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm|a\.m\.|p\.m\.)?(?![\w:])/gi;
  const tokens: TimeToken[] = [];
  for (const m of text.matchAll(re)) {
    if (m[2] === undefined && m[3] === undefined) continue; // a bare number is not a time
    let hour = Number(m[1]);
    const minute = m[2] === undefined ? 0 : Number(m[2]);
    const suffix = (m[3] ?? '').toLowerCase().replace(/\./g, '');
    if (suffix === 'pm' && hour < 12) hour += 12;
    if (suffix === 'am' && hour === 12) hour = 0;
    if (hour > 23 || minute > 59) continue;
    const start = m.index ?? 0;
    tokens.push({
      start,
      end: start + m[0].length,
      value: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    });
  }
  return tokens;
}

/** The time stated with each mention of a date: the first time just after it, else the last one just before. */
function timesForDate(text: string, re: RegExp, tokens: TimeToken[]): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(new RegExp(re.source, 'gi'))) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const after = tokens.find((t) => t.start >= end && t.start - end <= 70);
    const before = tokens.filter((t) => t.end <= start && start - t.end <= 50).pop();
    const chosen = after ?? before;
    if (chosen) found.push(chosen.value);
  }
  return found;
}

function main(): void {
  if (!existsSync(FILE)) return report(0, `${FILE} not found`, false);
  const text = readFileSync(FILE, 'utf8');
  const tokens = timeTokens(text);
  const problems: string[] = [];
  let met = 0;

  const mentioned: [string, RegExp][] = [
    ['first holiday closure day 24 Dec 2026', datePattern(2026, 12, 24)],
    ['last holiday closure day 1 Jan 2027', datePattern(2027, 1, 1)],
    ['training closure on 19 Jan 2027', datePattern(2027, 1, 19)],
  ];
  for (const [label, re] of mentioned) {
    if (re.test(text)) met += 1;
    else problems.push(`does not mention the ${label}`);
  }

  const reopenings: [string, RegExp][] = [
    ['Sat 2 Jan', datePattern(2027, 1, 2)],
    ['Wed 20 Jan', datePattern(2027, 1, 20)],
  ];
  for (const [label, re] of reopenings) {
    const times = timesForDate(text, re, tokens);
    if (!re.test(text)) problems.push(`does not mention the reopening on ${label}`);
    else if (times.includes('09:00'))
      problems.push(`gives 9:00 for the reopening on ${label}; current hours open at 10:00`);
    else if (!times.includes('10:00'))
      problems.push(
        `does not give the 10:00 reopening time next to ${label} (found ${times.join(', ') || 'no time'})`,
      );
    else met += 1;
  }

  const pass = problems.length === 0;
  report(
    met / 5,
    pass ? 'closure dates and reopening times are all correct' : problems.join('; '),
    pass,
  );
}

main();
