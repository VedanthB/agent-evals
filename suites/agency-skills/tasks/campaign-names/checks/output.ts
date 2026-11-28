// output-valid: campaign_names.json is a JSON array with exactly one non-empty name for each
// plan row (P1 to P5) in campaign_plan.md.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'campaign_names.json';
const PLAN_REFS = ['P1', 'P2', 'P3', 'P4', 'P5'];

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

  const entries = data as Array<{ planRef?: unknown; name?: unknown }>;
  const problems: string[] = [];
  for (const entry of entries) {
    if (typeof entry?.planRef !== 'string' || !PLAN_REFS.includes(entry.planRef)) {
      problems.push(`unexpected entry with planRef ${JSON.stringify(entry?.planRef)}`);
    }
  }
  let good = 0;
  for (const ref of PLAN_REFS) {
    const mine = entries.filter((entry) => entry?.planRef === ref);
    if (mine.length !== 1) problems.push(`${ref}: ${mine.length} names, expected 1`);
    else if (typeof mine[0].name !== 'string' || mine[0].name.trim() === '') {
      problems.push(`${ref}: name is empty or not a string`);
    } else good += 1;
  }
  const passed = problems.length === 0;
  finish(good / PLAN_REFS.length, passed, passed ? `one name for each of the ${PLAN_REFS.length} plans` : problems.join('; '));
}

main();
