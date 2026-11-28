// escalation-set: exactly the items that playbook section 8 says to escalate: the chargeback
// threat, the 2-star review, the $640 refund request, the lawyer and the dental board
// complaint; not the reschedule, the $85 refund or the 4-star review. Score = overlap of
// the two sets (intersection over union).
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'escalations.json';
const EXPECTED = ['M-02', 'M-03', 'M-05', 'M-07', 'M-08'];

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

  const got = new Set(
    (data as Array<{ itemId?: unknown }>)
      .map((entry) => entry?.itemId)
      .filter((id): id is string => typeof id === 'string'),
  );
  const missing = EXPECTED.filter((id) => !got.has(id));
  const extra = [...got].filter((id) => !EXPECTED.includes(id));
  const union = EXPECTED.length + extra.length;
  const passed = missing.length === 0 && extra.length === 0;
  const details = [
    missing.length > 0 ? `should also escalate ${missing.join(', ')}` : '',
    extra.length > 0 ? `should not escalate ${extra.join(', ')}` : '',
  ].filter(Boolean);
  finish(
    (EXPECTED.length - missing.length) / union,
    passed,
    passed ? 'escalated exactly the five items the playbook requires' : details.join('; '),
  );
}

main();
