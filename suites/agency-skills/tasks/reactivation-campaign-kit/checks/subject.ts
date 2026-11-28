// email-subject: playbook section 3, "[TPT] <Topic> – Feb 4" (en dash, email send date).
// A third for the code prefix, a third for the dash and date ending (half of that when only
// the dash or its spacing is wrong), a third for a clean topic (no emoji, no trailing
// punctuation). Only an exact subject passes.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'campaign_kit.json';
const PREFIX = '[TPT] ';
const DATE = 'Feb 4';
const EN_DASH = '–';
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u;

function finish(score: number, passed: boolean, details: string): void {
  console.log(JSON.stringify({ score: Math.round(score * 1000) / 1000, details }));
  process.exitCode = passed ? 0 : 1;
}

function main(): void {
  if (!fs.existsSync(FILE)) return finish(0, false, `${FILE} was not written`);
  let data: unknown;
  try {
    data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (error) {
    return finish(0, false, `${FILE} is not valid JSON: ${(error as Error).message}`);
  }
  const raw = (data as { email?: { subject?: unknown } } | null)?.email?.subject;
  if (typeof raw !== 'string' || raw.trim() === '') return finish(0, false, 'email.subject is missing');

  const subject = raw.trim();
  const issues: string[] = [];
  let points = 0;
  let topic = subject;

  if (subject.startsWith(PREFIX)) {
    points += 1;
    topic = topic.slice(PREFIX.length);
  } else issues.push(`does not start with "${PREFIX}"`);

  const exactEnding = ` ${EN_DASH} ${DATE}`;
  const looseEnding = new RegExp(`\\s*[-‐-―]\\s*${DATE}$`);
  if (subject.endsWith(exactEnding)) {
    points += 1;
    topic = topic.slice(0, -exactEnding.length);
  } else if (looseEnding.test(subject)) {
    points += 0.5;
    topic = topic.replace(looseEnding, '');
    issues.push(`date needs " ${EN_DASH} " (en dash, one space each side) before it`);
  } else issues.push(`does not end with " ${EN_DASH} ${DATE}" (the email send date)`);

  if (topic.trim() !== '' && !EMOJI.test(topic) && !/[.!?,;:]\s*$/.test(topic)) points += 1;
  else issues.push('topic is empty, has an emoji or ends with punctuation');

  const passed = issues.length === 0;
  finish(points / 3, passed, passed ? 'subject follows the house format' : `subject ${JSON.stringify(raw)} ${issues.join(', ')}`);
}

main();
