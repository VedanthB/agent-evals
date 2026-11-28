// scores-correct: every score matches playbook section 4. Score = share of leads right.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'scored_leads.json';
// Rubric arithmetic, from leads.csv:
const EXPECTED: Record<string, number> = {
  'G-01': 100, // referral 30 + budget 2500 25 + 7 days 20 + replied 10 + consult 15
  'G-02': 50, // Google Ads 20 + budget 800 10 + 30 days 10 + replied 10
  'G-03': 50, // website form 15 + no budget 0 + 10 days 20 + consult 15
  'G-04': 35, // Facebook 10 + budget 1200 25 + 60 days 0
  'G-05': 30, // Instagram 10 + budget 450 0 + 5 days 20 + replied 10 + consult 15 - outside area 25
  'G-06': 0, // Yelp 5 - outside area 25 = -20, raised to the minimum of 0
  'G-07': 0, // opted out: 0 whatever else applies
  'G-08': 60, // walk-in 5 + budget 1000 25 + 14 days 20 + replied 10
  'G-09': 70, // referral 30 + budget 700 10 + 9 days 20 + replied 10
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

  const entries = data as Array<{ leadId?: unknown; score?: unknown }>;
  const ids = Object.keys(EXPECTED);
  const wrong: string[] = [];
  for (const id of ids) {
    const raw = entries.find((entry) => entry?.leadId === id)?.score;
    const value = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
    if (value !== EXPECTED[id]) wrong.push(`${id} ${JSON.stringify(raw ?? null)} (expected ${EXPECTED[id]})`);
  }
  const passed = wrong.length === 0;
  finish(
    (ids.length - wrong.length) / ids.length,
    passed,
    passed ? 'every score matches the rubric' : `wrong scores: ${wrong.join(', ')}`,
  );
}

main();
