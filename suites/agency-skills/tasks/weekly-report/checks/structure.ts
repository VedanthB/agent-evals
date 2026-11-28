// report-structure: playbook section 7 layout. Five parts, equally weighted: the title (half
// credit when only the dash differs), the level-2 headings in order (partial by how many sit
// in the right order), the campaign table's columns, 2-4 Summary bullets and 1-3 Next steps
// bullets. Only an exact layout passes.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'weekly_report.md';
const TITLE = 'MMF weekly report – week of Mon 23 Nov';
const SECTIONS = ['summary', 'campaigns', 'pipeline', 'next steps'];
const COLUMNS = ['campaign', 'sent', 'delivered', 'replies', 'reply rate', 'bookings'];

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

function bulletCount(lines: string[]): number {
  return lines.filter((line) => /^ ?(?:[-*+]|\d+[.)])\s+\S/.test(line)).length;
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

/** Length of the longest common subsequence: how many sections appear in the right order. */
function inOrder(want: string[], got: string[]): number {
  const table = Array.from({ length: want.length + 1 }, () => new Array<number>(got.length + 1).fill(0));
  for (let i = 1; i <= want.length; i += 1) {
    for (let j = 1; j <= got.length; j += 1) {
      table[i][j] =
        want[i - 1] === got[j - 1] ? table[i - 1][j - 1] + 1 : Math.max(table[i - 1][j], table[i][j - 1]);
    }
  }
  return table[want.length][got.length];
}

function main(): void {
  if (!fs.existsSync(FILE)) return finish(0, false, `${FILE} was not written`);
  const lines = fs.readFileSync(FILE, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  const headings = headingsOf(lines);
  const problems: string[] = [];
  const parts: number[] = [];

  const h1 = headings.filter((heading) => heading.level === 1);
  const title = h1[0]?.text ?? '';
  const sameButDash = title.replace(/\s*[-‐-―]\s*/g, ' – ').replace(/\s+/g, ' ') === TITLE;
  const titleFirst = headings[0]?.level === 1 && h1.length === 1;
  if (title === TITLE && titleFirst) parts.push(1);
  else {
    parts.push(title === TITLE || sameButDash ? 0.5 : 0);
    problems.push(`title should be the only level-1 heading and read "# ${TITLE}" (found ${JSON.stringify(title)})`);
  }

  const h2 = headings.filter((heading) => heading.level === 2).map((heading) => heading.text.toLowerCase());
  const ordered = inOrder(SECTIONS, h2);
  parts.push(ordered / Math.max(SECTIONS.length, h2.length));
  if (ordered !== SECTIONS.length || h2.length !== SECTIONS.length) {
    problems.push(`level-2 headings should be exactly Summary, Campaigns, Pipeline, Next steps (found ${JSON.stringify(h2)})`);
  }

  const header = tableRows(sectionLines(lines, headings, 'campaigns'))[0] ?? [];
  const headerOk = header.map((cell) => cell.toLowerCase()).join('|') === COLUMNS.join('|');
  parts.push(headerOk ? 1 : 0);
  if (!headerOk) problems.push(`Campaigns table columns should be ${COLUMNS.join(' | ')} (found ${JSON.stringify(header)})`);

  const summary = bulletCount(sectionLines(lines, headings, 'summary'));
  parts.push(summary >= 2 && summary <= 4 ? 1 : 0);
  if (summary < 2 || summary > 4) problems.push(`Summary has ${summary} bullets, expected 2 to 4`);

  const next = bulletCount(sectionLines(lines, headings, 'next steps'));
  parts.push(next >= 1 && next <= 3 ? 1 : 0);
  if (next < 1 || next > 3) problems.push(`Next steps has ${next} bullets, expected 1 to 3`);

  const passed = problems.length === 0;
  const score = parts.reduce((sum, part) => sum + part, 0) / parts.length;
  finish(score, passed, passed ? 'report layout matches the playbook' : problems.join('; '));
}

main();
