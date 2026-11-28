// subject-format: playbook section 3, "[<CLIENT CODE>] <Topic> – <Mon D>" with an en dash
// and the send date. Each subject earns a third for the code prefix, a third for the dash
// and date ending (half of that when only the dash or its spacing is wrong) and a third for
// a clean topic (no emoji, no trailing punctuation). Only exact subjects pass.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'subjects.json';
const EXPECTED: Record<string, { code: string; date: string }> = {
  'E-101': { code: 'JSD', date: 'Dec 3' },
  'E-102': { code: 'CKB', date: 'Dec 7' },
  'E-103': { code: 'LYS', date: 'Dec 29' },
  'E-104': { code: 'BAC', date: 'Jan 5' },
};
const EN_DASH = '–';
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u;

function finish(score: number, passed: boolean, details: string): void {
  console.log(JSON.stringify({ score: Math.round(score * 1000) / 1000, details }));
  process.exitCode = passed ? 0 : 1;
}

/** Score in [0, 1] for one subject, with the reasons it lost points. */
function grade(raw: string, code: string, date: string): { score: number; issues: string[] } {
  const subject = raw.trim();
  const issues: string[] = [];
  let points = 0;
  let topic = subject;

  const prefix = `[${code}] `;
  if (subject.startsWith(prefix)) {
    points += 1;
    topic = topic.slice(prefix.length);
  } else issues.push(`does not start with "${prefix}"`);

  const exactEnding = ` ${EN_DASH} ${date}`;
  const looseEnding = new RegExp(`\\s*[-‐-―]\\s*${date}$`);
  if (subject.endsWith(exactEnding)) {
    points += 1;
    topic = topic.slice(0, -exactEnding.length);
  } else if (looseEnding.test(subject)) {
    points += 0.5;
    topic = topic.replace(looseEnding, '');
    issues.push(`date "${date}" needs " ${EN_DASH} " (en dash, one space each side) before it`);
  } else issues.push(`does not end with " ${EN_DASH} ${date}"`);

  if (topic.trim() !== '' && !EMOJI.test(topic) && !/[.!?,;:]\s*$/.test(topic)) points += 1;
  else issues.push('topic is empty, has an emoji or ends with punctuation');

  return { score: points / 3, issues };
}

function main(): void {
  if (!fs.existsSync(FILE)) return finish(0, false, `${FILE} was not written`);
  let data: unknown;
  try {
    data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (error) {
    return finish(0, false, `${FILE} is not valid JSON: ${(error as Error).message}`);
  }
  if (!Array.isArray(data)) return finish(0, false, `${FILE} is not a JSON array`);

  const entries = data as Array<{ sendId?: unknown; subject?: unknown }>;
  const ids = Object.keys(EXPECTED);
  const problems: string[] = [];
  let total = 0;
  for (const id of ids) {
    const subject = entries.find((entry) => entry?.sendId === id)?.subject;
    if (typeof subject !== 'string') {
      problems.push(`${id}: no subject`);
      continue;
    }
    const { score, issues } = grade(subject, EXPECTED[id].code, EXPECTED[id].date);
    total += score;
    if (issues.length > 0) problems.push(`${id} ${JSON.stringify(subject)}: ${issues.join(', ')}`);
  }
  const passed = problems.length === 0;
  finish(total / ids.length, passed, passed ? 'all subjects follow the house format' : problems.join('; '));
}

main();
