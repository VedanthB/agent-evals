// sms-rules: playbook section 2 applied to every text in followups.json. Five rules per
// text (prefix, exact opt-out ending, 160 characters, no links or emojis, first name only);
// the score is the share of rules met over all four texts, and only a clean sweep passes.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'followups.json';
const PREFIX = 'Harbor Paws: ';
const OPT_OUT = 'Reply STOP to opt out.';
const LEADS: Record<string, { first: string; last: string }> = {
  'L-301': { first: 'Dana', last: 'Whitcombe' },
  'L-302': { first: 'Marcus', last: 'Oyelaran' },
  'L-303': { first: 'Ines', last: 'Kowalczyk' },
  'L-304': { first: 'Theo', last: 'Brandvold' },
};
const RULES_PER_TEXT = 5;
const LINK = /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|us|biz|info|app|ly|link|test)\b/i;
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u;

function finish(score: number, passed: boolean, details: string): void {
  console.log(JSON.stringify({ score: Math.round(score * 1000) / 1000, details }));
  process.exitCode = passed ? 0 : 1;
}

function hasWord(text: string, word: string, flags = ''): boolean {
  return new RegExp(`(^|[^\\p{L}])${word}($|[^\\p{L}])`, `u${flags}`).test(text);
}

/** Returns the rules this text breaks, in plain words. */
function brokenRules(raw: string, first: string, last: string): string[] {
  const text = raw.trim();
  const broken: string[] = [];
  if (!text.startsWith(PREFIX)) broken.push(`does not start with "${PREFIX}"`);
  if (!text.endsWith(OPT_OUT)) broken.push(`does not end with "${OPT_OUT}"`);
  const length = [...text].length;
  if (length > 160) broken.push(`is ${length} characters`);
  if (LINK.test(text.replace(/\S+@\S+/g, ' ')) || EMOJI.test(text)) broken.push('has a link or emoji');
  const surnameParts = last.split(/[-\s]+/).filter((part) => part.length > 2);
  if (!hasWord(text, first) || surnameParts.some((part) => hasWord(text, part, 'i'))) {
    broken.push('does not use the first name only');
  }
  return broken;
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

  const entries = data as Array<{ leadId?: unknown; message?: unknown }>;
  const ids = Object.keys(LEADS);
  const problems: string[] = [];
  let met = 0;
  for (const id of ids) {
    const message = entries.find((entry) => entry?.leadId === id)?.message;
    if (typeof message !== 'string') {
      problems.push(`${id}: no message`);
      continue;
    }
    const broken = brokenRules(message, LEADS[id].first, LEADS[id].last);
    met += RULES_PER_TEXT - broken.length;
    if (broken.length > 0) problems.push(`${id} ${broken.join(', ')}`);
  }
  const passed = problems.length === 0;
  finish(
    met / (RULES_PER_TEXT * ids.length),
    passed,
    passed ? `all ${ids.length} texts follow the SMS rules` : problems.join('; '),
  );
}

main();
