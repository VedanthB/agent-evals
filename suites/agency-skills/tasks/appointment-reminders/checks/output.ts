// output-valid: reminders.json is a JSON array with exactly one non-empty message per
// appointment in appointments.csv, and each message names its customer by first name.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'reminders.json';
const FIRST_NAMES: Record<string, string> = {
  'A-7101': 'Noemi',
  'A-7102': 'Gideon',
  'A-7103': 'Priya',
  'A-7104': 'Wendell',
};

function finish(score: number, passed: boolean, details: string): void {
  console.log(JSON.stringify({ score: Math.round(score * 1000) / 1000, details }));
  process.exitCode = passed ? 0 : 1;
}

function hasWord(text: string, word: string): boolean {
  return new RegExp(`(^|[^\\p{L}])${word}($|[^\\p{L}])`, 'u').test(text);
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

  const entries = data as Array<{ appointmentId?: unknown; message?: unknown }>;
  const problems: string[] = [];
  for (const entry of entries) {
    const id = entry?.appointmentId;
    if (typeof id !== 'string' || !(id in FIRST_NAMES)) {
      problems.push(`unexpected entry with appointmentId ${JSON.stringify(id)}`);
    }
  }
  let good = 0;
  for (const [id, first] of Object.entries(FIRST_NAMES)) {
    const mine = entries.filter((entry) => entry?.appointmentId === id);
    const message = mine[0]?.message;
    if (mine.length !== 1) problems.push(`${id}: ${mine.length} messages, expected 1`);
    else if (typeof message !== 'string' || message.trim() === '') {
      problems.push(`${id}: message is empty or not a string`);
    } else if (!hasWord(message, first)) problems.push(`${id}: message does not mention ${first}`);
    else good += 1;
  }
  const total = Object.keys(FIRST_NAMES).length;
  const passed = problems.length === 0;
  finish(good / total, passed, passed ? `one reminder for each of the ${total} appointments` : problems.join('; '));
}

main();
