// output-valid: hot_lead_texts.json is a JSON array of leads from new_leads.csv (no
// duplicates), each with a numeric score and a non-empty message naming the lead.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'hot_lead_texts.json';
const FIRST_NAMES: Record<string, string> = {
  'Y-01': 'Ruth',
  'Y-02': 'Sven',
  'Y-03': 'Keiko',
  'Y-04': 'Omar',
  'Y-05': 'Talia',
  'Y-06': 'Felipe',
  'Y-07': 'Wren',
};

function finish(score: number, passed: boolean, details: string): void {
  console.log(JSON.stringify({ score: Math.round(score * 1000) / 1000, details }));
  process.exitCode = passed ? 0 : 1;
}

function hasWord(text: string, word: string): boolean {
  return new RegExp(`(^|[^\\p{L}])${word}($|[^\\p{L}])`, 'u').test(text);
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

  const entries = data as Array<{ leadId?: unknown; score?: unknown; message?: unknown }>;
  const problems: string[] = [];
  const seen = new Set<string>();
  let good = 0;
  for (const entry of entries) {
    const id = entry?.leadId;
    if (typeof id !== 'string' || !(id in FIRST_NAMES)) {
      problems.push(`leadId ${JSON.stringify(id)} is not in new_leads.csv`);
      continue;
    }
    if (seen.has(id)) {
      problems.push(`${id} is listed more than once`);
      continue;
    }
    seen.add(id);
    if (!isNumeric(entry.score)) problems.push(`${id}: score is not a number`);
    else if (typeof entry.message !== 'string' || !hasWord(entry.message, FIRST_NAMES[id])) {
      problems.push(`${id}: message is missing or does not name ${FIRST_NAMES[id]}`);
    } else good += 1;
  }
  const passed = problems.length === 0;
  const score = entries.length === 0 ? 1 : good / entries.length;
  finish(score, passed, passed ? `${entries.length} well-formed lead texts` : problems.join('; '));
}

main();
