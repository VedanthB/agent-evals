// sms-rules: playbook section 2 applied to the SMS template in campaign_kit.json. Five
// rules: "Tidewell PT: " prefix, exact opt-out ending, 160 characters counted as written,
// no links or emojis, and the greeting uses the {first_name} merge field and no other name
// field. Score = share of rules met; only all five pass.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'campaign_kit.json';
const PREFIX = 'Tidewell PT: ';
const OPT_OUT = 'Reply STOP to opt out.';
const RULES = 5;
const LINK = /\bhttps?:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|us|biz|info|app|ly|link|test)\b/i;
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u;
const OTHER_NAME_FIELD = /\{\s*(?:last_name|full_name|name|surname)\s*\}/i;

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
  const message = (data as { sms?: { message?: unknown } } | null)?.sms?.message;
  if (typeof message !== 'string' || message.trim() === '') return finish(0, false, 'sms.message is missing');

  const text = message.trim();
  const broken: string[] = [];
  if (!text.startsWith(PREFIX)) broken.push(`does not start with "${PREFIX}"`);
  if (!text.endsWith(OPT_OUT)) broken.push(`does not end with "${OPT_OUT}"`);
  const length = [...text].length;
  if (length > 160) broken.push(`is ${length} characters`);
  if (LINK.test(text.replace(/\S+@\S+/g, ' ')) || EMOJI.test(text)) broken.push('has a link or emoji');
  if (!text.includes('{first_name}') || OTHER_NAME_FIELD.test(text)) {
    broken.push('does not greet with {first_name} only');
  }
  const passed = broken.length === 0;
  finish((RULES - broken.length) / RULES, passed, passed ? 'SMS template follows the SMS rules' : `SMS ${broken.join(', ')}`);
}

main();
