// tag-format: playbook section 5, every tag is "<prefix>:<value>" in lower-case kebab case
// with no spaces. Score = share of well-formed tags.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'contact_tags.json';
const CONTACT_IDS = ['C-501', 'C-502', 'C-503', 'C-504', 'C-505', 'C-506', 'C-507'];
const KEBAB = '[a-z0-9]+(?:-[a-z0-9]+)*';
const TAG = new RegExp(`^${KEBAB}:${KEBAB}$`);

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
  const tags = CONTACT_IDS.flatMap((id) => (Array.isArray(map[id]) ? (map[id] as unknown[]) : []));
  if (tags.length === 0) return finish(0, false, 'no tags found for the exported contacts');
  const bad = tags.filter((tag) => typeof tag !== 'string' || !TAG.test(tag));
  const passed = bad.length === 0;
  finish(
    (tags.length - bad.length) / tags.length,
    passed,
    passed
      ? `all ${tags.length} tags are lower-case prefix:value`
      : `${bad.length} of ${tags.length} tags are not lower-case prefix:value, e.g. ${bad.slice(0, 5).map((tag) => JSON.stringify(tag)).join(', ')}`,
  );
}

main();
