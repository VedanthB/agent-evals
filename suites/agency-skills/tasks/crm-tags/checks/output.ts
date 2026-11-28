// output-valid: contact_tags.json is a JSON object whose keys are exactly the contact ids in
// contacts_export.csv, each mapped to a non-empty array of strings.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'contact_tags.json';
const CONTACT_IDS = ['C-501', 'C-502', 'C-503', 'C-504', 'C-505', 'C-506', 'C-507'];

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
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return finish(0, false, `${FILE} is not a JSON object keyed by contact_id`);
  }

  const map = data as Record<string, unknown>;
  const problems: string[] = [];
  for (const key of Object.keys(map)) {
    if (!CONTACT_IDS.includes(key)) problems.push(`unexpected key ${JSON.stringify(key)}`);
  }
  let good = 0;
  for (const id of CONTACT_IDS) {
    const tags = map[id];
    if (!Array.isArray(tags) || tags.length === 0) problems.push(`${id}: no tag array`);
    else if (!tags.every((tag) => typeof tag === 'string' && tag.trim() !== '')) {
      problems.push(`${id}: tags must be non-empty strings`);
    } else good += 1;
  }
  const passed = problems.length === 0;
  finish(good / CONTACT_IDS.length, passed, passed ? `tags for all ${CONTACT_IDS.length} contacts` : problems.join('; '));
}

main();
