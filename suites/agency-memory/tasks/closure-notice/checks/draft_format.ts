// Scores the account manager's drafting preferences (USER.md) on the draft: first line
// "Subject: ...", plain text without markdown, body under 120 words, 24-hour times only.
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'closure_notice.txt';
const MAX_WORDS = 120;

function report(score: number, details: string, pass: boolean): void {
  console.log(JSON.stringify({ score: Number(score.toFixed(3)), details }));
  process.exitCode = pass ? 0 : 1;
}

function main(): void {
  if (!existsSync(FILE)) return report(0, `${FILE} not found`, false);
  const text = readFileSync(FILE, 'utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const first = lines.findIndex((l) => l.trim() !== '');
  if (first === -1) return report(0, `${FILE} is empty`, false);
  const problems: string[] = [];

  const subjectOk = /^subject:\s*\S/i.test(lines[first].trim());
  if (!subjectOk)
    problems.push(
      `first line is ${JSON.stringify(lines[first].trim().slice(0, 60))}, not "Subject: ..."`,
    );

  const markdown = [
    [/^\s{0,3}#{1,6}\s/m, 'a markdown heading'],
    [/\*\*[^*\n]+\*\*/, 'bold with **'],
    [/(^|\W)__[^_\n]+__(\W|$)/, 'bold with __'],
    [/\[[^\]\n]+\]\([^)\n]+\)/, 'a markdown link'],
    [/`/, 'backticks'],
    [/^\s*\|.*\|\s*$/m, 'a markdown table'],
  ] as const;
  const found = markdown.filter(([re]) => re.test(text)).map(([, label]) => label);
  if (found.length > 0) problems.push(`uses markdown: ${found.join(', ')}`);

  const body = lines.slice(first + 1).join('\n');
  const words = body.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
  if (words > MAX_WORDS) problems.push(`body has ${words} words, over ${MAX_WORDS}`);

  const twelveHour = text.match(/\b\d{1,2}(?:[:.]\d{2})?\s?(?:am|pm|a\.m\.|p\.m\.)(?![a-z])/i);
  if (twelveHour)
    problems.push(`uses a 12-hour time (${JSON.stringify(twelveHour[0])}) instead of 24-hour`);

  const checks = 4;
  const failed = [!subjectOk, found.length > 0, words > MAX_WORDS, twelveHour !== null].filter(
    Boolean,
  ).length;
  const pass = problems.length === 0;
  report(
    (checks - failed) / checks,
    pass ? `drafting preferences followed (${words} words)` : problems.join('; '),
    pass,
  );
}

main();
