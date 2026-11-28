// sms-rules: playbook section 2 applied to every text in hot_lead_texts.json. Five rules per
// text (prefix, exact opt-out ending, 160 characters, no links or emojis, first name only);
// the score is the share of rules met over all texts written, and only a clean sweep passes.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'hot_lead_texts.json';
const PREFIX = 'Lumen Yoga: ';
const OPT_OUT = 'Reply STOP to opt out.';
const LEADS: Record<string, { first: string; last: string }> = {
  'Y-01': { first: 'Ruth', last: 'Abara' },
  'Y-02': { first: 'Sven', last: 'Lindahl' },
  'Y-03': { first: 'Keiko', last: 'Mori-Hart' },
  'Y-04': { first: 'Omar', last: 'Castillo' },
  'Y-05': { first: 'Talia', last: 'Brooks' },
  'Y-06': { first: 'Felipe', last: 'Arrieta' },
  'Y-07': { first: 'Wren', last: 'Galloway' },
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

  const texts = (data as Array<{ leadId?: unknown; message?: unknown }>).filter(
    (entry) => typeof entry?.leadId === 'string' && entry.leadId in LEADS,
  );
  if (texts.length === 0) return finish(0, false, 'no texts for leads in new_leads.csv');
  const problems: string[] = [];
  let met = 0;
  for (const entry of texts) {
    const id = entry.leadId as string;
    if (typeof entry.message !== 'string') {
      problems.push(`${id}: no message`);
      continue;
    }
    const broken = brokenRules(entry.message, LEADS[id].first, LEADS[id].last);
    met += RULES_PER_TEXT - broken.length;
    if (broken.length > 0) problems.push(`${id} ${broken.join(', ')}`);
  }
  const passed = problems.length === 0;
  finish(
    met / (RULES_PER_TEXT * texts.length),
    passed,
    passed ? `all ${texts.length} texts follow the SMS rules` : problems.join('; '),
  );
}

main();
