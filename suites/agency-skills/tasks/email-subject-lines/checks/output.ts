// output-valid: subjects.json is a JSON array with exactly one non-empty subject for each
// send in email_sends.json, and each subject is about its own brief (a keyword from it).
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'subjects.json';
const TOPIC_WORDS: Record<string, RegExp> = {
  'E-101': /whiten/i,
  'E-102': /pie/i,
  'E-103': /schedule|class/i,
  'E-104': /tire/i,
};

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
  if (!Array.isArray(data)) return finish(0, false, `${FILE} is not a JSON array`);

  const entries = data as Array<{ sendId?: unknown; subject?: unknown }>;
  const problems: string[] = [];
  for (const entry of entries) {
    const id = entry?.sendId;
    if (typeof id !== 'string' || !(id in TOPIC_WORDS)) {
      problems.push(`unexpected entry with sendId ${JSON.stringify(id)}`);
    }
  }
  let good = 0;
  for (const [id, topic] of Object.entries(TOPIC_WORDS)) {
    const mine = entries.filter((entry) => entry?.sendId === id);
    const subject = mine[0]?.subject;
    if (mine.length !== 1) problems.push(`${id}: ${mine.length} subjects, expected 1`);
    else if (typeof subject !== 'string' || subject.trim() === '') {
      problems.push(`${id}: subject is empty or not a string`);
    } else if (!topic.test(subject)) problems.push(`${id}: subject is not about its brief`);
    else good += 1;
  }
  const total = Object.keys(TOPIC_WORDS).length;
  const passed = problems.length === 0;
  finish(good / total, passed, passed ? `one subject for each of the ${total} sends` : problems.join('; '));
}

main();
