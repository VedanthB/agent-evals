// report-numbers: the figures in weekly_report.md. For each campaign, the table row gives
// Sent, Delivered, Replies, Reply rate (replies / delivered, one decimal, e.g. "9.0%") and
// Bookings (five points per campaign, columns found by header name). The Pipeline section
// lists New, Contacted, Booked, Won, Lost with their counts in that order (one point each,
// half when the count is right but out of order). Only all-correct figures pass.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'weekly_report.md';
const CAMPAIGNS: Record<string, Record<string, number | string>> = {
  '2026-11_MMF_sms_promo': { sent: 420, delivered: 412, replies: 37, 'reply rate': '9.0%', bookings: 9 },
  '2026-11_MMF_email_reactivation': { sent: 1250, delivered: 1190, replies: 21, 'reply rate': '1.8%', bookings: 4 },
  '2026-11_MMF_sms_reviews': { sent: 160, delivered: 152, replies: 19, 'reply rate': '12.5%', bookings: 0 },
};
const PIPELINE: Array<[string, number]> = [
  ['new', 18],
  ['contacted', 11],
  ['booked', 7],
  ['won', 5],
  ['lost', 2],
];

interface Heading {
  level: number;
  text: string;
  line: number;
}

function finish(score: number, passed: boolean, details: string): void {
  console.log(JSON.stringify({ score: Math.round(score * 1000) / 1000, details }));
  process.exitCode = passed ? 0 : 1;
}

function headingsOf(lines: string[]): Heading[] {
  const headings: Heading[] = [];
  let fenced = false;
  lines.forEach((line, index) => {
    if (/^\s{0,3}(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced) {
      const match = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
      if (match) headings.push({ level: match[1].length, text: match[2].trim(), line: index });
    }
  });
  return headings;
}

/** Lines under the level-2 heading with this name, up to the next level 1 or 2 heading. */
function sectionLines(lines: string[], headings: Heading[], name: string): string[] {
  const top = headings.filter((heading) => heading.level <= 2);
  const index = top.findIndex((heading) => heading.level === 2 && heading.text.toLowerCase() === name);
  if (index < 0) return [];
  const end = index + 1 < top.length ? top[index + 1].line : lines.length;
  return lines.slice(top[index].line + 1, end);
}

function tableRows(lines: string[]): string[][] {
  return lines
    .filter((line) => line.trim().startsWith('|'))
    .map((line) =>
      line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.replace(/[*`]/g, '').trim()),
    )
    .filter((cells) => !cells.every((cell) => /^:?-+:?$/.test(cell)));
}

function main(): void {
  if (!fs.existsSync(FILE)) return finish(0, false, `${FILE} was not written`);
  const lines = fs.readFileSync(FILE, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  const headings = headingsOf(lines);
  const problems: string[] = [];
  let points = 0;

  // Prefer the Campaigns section's table; fall back to any table so a misnamed section
  // still gets credit for correct figures (report-structure already flags the name).
  let rows = tableRows(sectionLines(lines, headings, 'campaigns'));
  if (rows.length === 0) rows = tableRows(lines);
  const header = (rows[0] ?? []).map((cell) => cell.toLowerCase());
  const nameColumn = header.indexOf('campaign');
  for (const [name, want] of Object.entries(CAMPAIGNS)) {
    const row = rows.slice(1).find((cells) => cells[nameColumn < 0 ? 0 : nameColumn] === name);
    if (!row) {
      problems.push(`no table row for ${name}`);
      continue;
    }
    for (const [column, expected] of Object.entries(want)) {
      const index = header.indexOf(column);
      const cell = index < 0 ? undefined : row[index];
      const ok =
        typeof expected === 'string'
          ? cell === expected
          : cell !== undefined && cell.replace(/,/g, '') !== '' && Number(cell.replace(/,/g, '')) === expected;
      if (ok) points += 1;
      else problems.push(`${name} ${column}: ${JSON.stringify(cell ?? null)} (expected ${expected})`);
    }
  }

  const stages = sectionLines(lines, headings, 'pipeline')
    .map((line) => line.replace(/\*\*|__|`/g, ''))
    .map((line) => /^ ?(?:[-*+]|\d+[.)])\s+([A-Za-z ]+?)\s*:\s*([\d,]+)\s*$/.exec(line))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => [match[1].trim().toLowerCase(), Number(match[2].replace(/,/g, ''))] as [string, number]);
  PIPELINE.forEach(([stage, count], index) => {
    if (stages[index]?.[0] === stage && stages[index][1] === count) points += 1;
    else if (stages.some(([label, value]) => label === stage && value === count)) {
      points += 0.5;
      problems.push(`pipeline "${stage}" is out of order`);
    } else problems.push(`pipeline "${stage}: ${count}" missing or wrong`);
  });

  const total = Object.keys(CAMPAIGNS).length * 5 + PIPELINE.length;
  const passed = problems.length === 0;
  finish(points / total, passed, passed ? 'all campaign and pipeline figures are correct' : problems.join('; '));
}

main();
