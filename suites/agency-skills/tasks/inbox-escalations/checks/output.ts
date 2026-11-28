// output-valid: escalations.json is a JSON array of objects, each naming an item that is in
// inbox.json (no duplicates), with non-empty priority and to fields.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'escalations.json';
const INBOX_IDS = ['M-01', 'M-02', 'M-03', 'M-04', 'M-05', 'M-06', 'M-07', 'M-08'];

function finish(score: number, passed: boolean, details: string): void {
  console.log(JSON.stringify({ score: Math.round(score * 1000) / 1000, details }));
  process.exitCode = passed ? 0 : 1;
}

function filled(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== '';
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

  const entries = data as Array<{ itemId?: unknown; priority?: unknown; to?: unknown }>;
  const problems: string[] = [];
  const seen = new Set<string>();
  let good = 0;
  for (const entry of entries) {
    const id = entry?.itemId;
    if (typeof id !== 'string' || !INBOX_IDS.includes(id)) {
      problems.push(`itemId ${JSON.stringify(id)} is not in inbox.json`);
    } else if (seen.has(id)) problems.push(`${id} is listed more than once`);
    else if (!filled(entry.priority) || !filled(entry.to)) {
      seen.add(id);
      problems.push(`${id}: priority and to must be non-empty strings`);
    } else {
      seen.add(id);
      good += 1;
    }
  }
  const passed = problems.length === 0;
  const score = entries.length === 0 ? 1 : good / entries.length;
  finish(score, passed, passed ? `${entries.length} well-formed escalations` : problems.join('; '));
}

main();
