// output-valid: scored_leads.json is a JSON array with exactly one entry per lead in
// leads.csv, each with a numeric score and a non-empty tier.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'scored_leads.json';
const LEAD_IDS = ['G-01', 'G-02', 'G-03', 'G-04', 'G-05', 'G-06', 'G-07', 'G-08', 'G-09'];

function finish(score: number, passed: boolean, details: string): void {
  console.log(JSON.stringify({ score: Math.round(score * 1000) / 1000, details }));
  process.exitCode = passed ? 0 : 1;
}

function isNumeric(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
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

  const entries = data as Array<{ leadId?: unknown; score?: unknown; tier?: unknown }>;
  const problems: string[] = [];
  for (const entry of entries) {
    if (typeof entry?.leadId !== 'string' || !LEAD_IDS.includes(entry.leadId)) {
      problems.push(`unexpected entry with leadId ${JSON.stringify(entry?.leadId)}`);
    }
  }
  let good = 0;
  for (const id of LEAD_IDS) {
    const mine = entries.filter((entry) => entry?.leadId === id);
    if (mine.length !== 1) problems.push(`${id}: ${mine.length} entries, expected 1`);
    else if (!isNumeric(mine[0].score)) problems.push(`${id}: score is not a number`);
    else if (typeof mine[0].tier !== 'string' || mine[0].tier.trim() === '') {
      problems.push(`${id}: tier is missing`);
    } else good += 1;
  }
  const passed = problems.length === 0;
  finish(good / LEAD_IDS.length, passed, passed ? `all ${LEAD_IDS.length} leads scored` : problems.join('; '));
}

main();
