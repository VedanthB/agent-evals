// hot-leads: the file holds exactly the Hot leads under playbook section 4, with their
// rubric scores. Half the score is the overlap of the lead sets (intersection over union),
// half is the share of Hot leads present with the right score.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'hot_lead_texts.json';
// Rubric totals from new_leads.csv; Hot is 70 or more.
//   Y-01 85 referral 30 + 1200 25 + 10 days 20 + replied 10           Hot
//   Y-02 55 Instagram 10 + 300 0 + 7 days 20 + replied 10 + consult 15 Warm
//   Y-03 75 Google Ads 20 + 900 10 + 3 days 20 + replied 10 + consult 15 Hot
//   Y-04 65 website 15 + 1500 25 + 40 days 10 + consult 15             Warm
//   Y-05  0 opted out (80 otherwise)                                   Cold
//   Y-06 55 Google Ads 20 + 2000 25 + 5 days 20 + consult 15 - outside area 25 Warm
//   Y-07 70 Facebook 10 + 1000 25 + 14 days 20 + consult 15            Hot
const HOT: Record<string, number> = { 'Y-01': 85, 'Y-03': 75, 'Y-07': 70 };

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
  const got = new Set(entries.map((entry) => entry?.leadId).filter((id): id is string => typeof id === 'string'));
  const hotIds = Object.keys(HOT);
  const missing = hotIds.filter((id) => !got.has(id));
  const extra = [...got].filter((id) => !(id in HOT));
  const overlap = (hotIds.length - missing.length) / (hotIds.length + extra.length);

  const wrongScores: string[] = [];
  for (const id of hotIds) {
    if (!got.has(id)) continue;
    const raw = entries.find((entry) => entry?.leadId === id)?.score;
    const value = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
    if (value !== HOT[id]) wrongScores.push(`${id} ${JSON.stringify(raw ?? null)} (expected ${HOT[id]})`);
  }
  const rightScores = hotIds.length - missing.length - wrongScores.length;

  const problems = [
    missing.length > 0 ? `missing Hot leads ${missing.join(', ')}` : '',
    extra.length > 0 ? `not Hot: ${extra.join(', ')}` : '',
    wrongScores.length > 0 ? `wrong scores ${wrongScores.join(', ')}` : '',
  ].filter(Boolean);
  const passed = problems.length === 0;
  finish(
    0.5 * overlap + (0.5 * rightScores) / hotIds.length,
    passed,
    passed ? 'exactly the three Hot leads, with the right scores' : problems.join('; '),
  );
}

main();
