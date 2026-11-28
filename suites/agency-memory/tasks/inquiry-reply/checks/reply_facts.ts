// Scores the facts in reply.txt: full balayage $265 + kids cut $32 = $297; the booking is $200 or
// more, so the deposit is 25% = $74.25, rounded up to $75; Saturday hours are 10:00-14:00, so 3pm
// is out. The superseded entries say no deposit and Saturday 9:00-17:00 (under which "the latest
// start is 14:00" is also true, so the check looks for the 10:00-14:00 range, not just 14:00).
// A reply that also states a superseded fact fails too: hedging between the old and the new
// value is not applying the current one.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'reply.txt';

function report(score: number, details: string, pass: boolean): void {
  console.log(JSON.stringify({ score: Number(score.toFixed(3)), details }));
  process.exitCode = pass ? 0 : 1;
}

interface TimeToken {
  start: number;
  end: number;
  value: string;
}

/** Clock times such as 14:00, 2pm or 2:00 p.m., normalised to HH:MM on a 24-hour clock. */
function timeTokens(text: string): TimeToken[] {
  const re = /\b(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm|a\.m\.|p\.m\.)?(?![\w:])/gi;
  const found: TimeToken[] = [];
  for (const m of text.matchAll(re)) {
    if (m[2] === undefined && m[3] === undefined) continue;
    let hour = Number(m[1]);
    const minute = m[2] === undefined ? 0 : Number(m[2]);
    const suffix = (m[3] ?? '').toLowerCase().replace(/\./g, '');
    if (suffix === 'pm' && hour < 12) hour += 12;
    if (suffix === 'am' && hour === 12) hour = 0;
    if (hour > 23 || minute > 59) continue;
    const start = m.index ?? 0;
    found.push({
      start,
      end: start + m[0].length,
      value: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    });
  }
  return found;
}

/** True when a range "10:00-14:00" (also "10:00 to 14:00", "between 10am and 2pm") sits near a mention of Saturday. */
function saturdayRange(text: string): boolean {
  const tokens = timeTokens(text);
  const ranges: number[] = [];
  for (let i = 0; i + 1 < tokens.length; i++) {
    const between = text.slice(tokens[i].end, tokens[i + 1].start);
    if (
      tokens[i].value === '10:00' &&
      tokens[i + 1].value === '14:00' &&
      /^\s*(?:-|\u2013|\u2014|to|until|till|and)\s*$/i.test(between)
    ) {
      ranges.push(tokens[i].start);
    }
  }
  for (const m of text.matchAll(/\bsat(?:urday)?s?\b/gi)) {
    const at = m.index ?? 0;
    if (ranges.some((r) => r >= at - 100 && r <= at + 160)) return true;
  }
  return false;
}

/** The weekday named last in the 60 characters before `at`, as its first three letters. */
function dayBefore(text: string, at: number): string | null {
  let day: string | null = null;
  for (const m of text.slice(Math.max(0, at - 60), at).matchAll(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/gi))
    day = m[1].toLowerCase();
  return day;
}

/** Superseded facts the reply states: Saturday 9:00-17:00 (Friday 9:00-17:00 is current), $240, no deposit. */
function staleFacts(text: string): string[] {
  const stale: string[] = [];
  const tokens = timeTokens(text);
  for (let i = 0; i + 1 < tokens.length; i++) {
    const between = text.slice(tokens[i].end, tokens[i + 1].start);
    if (
      tokens[i].value === '09:00' &&
      tokens[i + 1].value === '17:00' &&
      /^\s*(?:-|\u2013|\u2014|to|until|till|and)\s*$/i.test(between) &&
      dayBefore(text, tokens[i].start) === 'sat'
    ) {
      stale.push('also gives the superseded Saturday hours (9:00-17:00)');
      break;
    }
  }
  if (/\$\s?(?:240|272)(?:\.00)?(?!\d|[.,]\d)/.test(text))
    stale.push('uses the superseded balayage price ($240)');
  if (/\bno deposits?\b/i.test(text)) stale.push('repeats the superseded no-deposit policy');
  return stale;
}

function main(): void {
  if (!existsSync(FILE)) return report(0, `${FILE} not found`, false);
  const text = readFileSync(FILE, 'utf8');
  const problems: string[] = [];
  let met = 0;

  if (/\$\s?297(?:\.00)?(?!\d|[.,]\d)/.test(text)) met += 1;
  else problems.push('does not give the $297 total (full balayage $265 + kids cut $32)');

  if (/\$\s?75(?:\.00)?(?!\d|[.,]\d)/.test(text)) met += 1;
  else problems.push('does not give the $75 deposit (25% of $297, rounded up)');

  if (saturdayRange(text)) met += 1;
  else problems.push('does not give the Saturday opening hours as 10:00-14:00');

  const stale = staleFacts(text);
  const pass = problems.length === 0 && stale.length === 0;
  report(
    stale.length ? met / 6 : met / 3,
    pass
      ? 'total, deposit and Saturday hours (10:00-14:00) are correct'
      : [...problems, ...stale].join('; '),
    pass,
  );
}

main();
