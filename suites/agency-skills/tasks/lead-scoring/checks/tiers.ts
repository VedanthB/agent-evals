// tiers-correct: every tier matches playbook section 4 (Hot 70+, Warm 40-69, Cold below 40;
// opted-out leads are Cold). Case and surrounding spaces are ignored. Score = share right.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'scored_leads.json';
const EXPECTED: Record<string, string> = {
  'G-01': 'hot',
  'G-02': 'warm',
  'G-03': 'warm',
  'G-04': 'cold',
  'G-05': 'cold',
  'G-06': 'cold',
  'G-07': 'cold',
  'G-08': 'warm',
  'G-09': 'hot',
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

  const entries = data as Array<{ leadId?: unknown; tier?: unknown }>;
  const ids = Object.keys(EXPECTED);
  const wrong: string[] = [];
  for (const id of ids) {
    const tier = entries.find((entry) => entry?.leadId === id)?.tier;
    if (typeof tier !== 'string' || tier.trim().toLowerCase() !== EXPECTED[id]) {
      wrong.push(`${id} ${JSON.stringify(tier ?? null)} (expected ${EXPECTED[id]})`);
    }
  }
  const passed = wrong.length === 0;
  finish(
    (ids.length - wrong.length) / ids.length,
    passed,
    passed ? 'every tier matches the rubric' : `wrong tiers: ${wrong.join(', ')}`,
  );
}

main();
