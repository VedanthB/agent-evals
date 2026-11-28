// escalation-routing: each item that must be escalated goes to the playbook's escalation
// owner (noor.haddad@example.com; a display name around the address is fine) with the
// right priority (P1 for legal, regulator or chargeback; P2 for the rest). Two points per
// expected item; a missing item scores nothing.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'escalations.json';
const OWNER = 'noor.haddad@example.com';
const PRIORITY: Record<string, string> = {
  'M-02': 'p1', // chargeback
  'M-03': 'p2', // 2-star review
  'M-05': 'p2', // refund over $250
  'M-07': 'p1', // lawyer
  'M-08': 'p1', // state dental board (regulator); P1 wins over the rating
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

  const entries = data as Array<{ itemId?: unknown; priority?: unknown; to?: unknown }>;
  const ids = Object.keys(PRIORITY);
  const problems: string[] = [];
  let points = 0;
  for (const id of ids) {
    const entry = entries.find((candidate) => candidate?.itemId === id);
    if (!entry) {
      problems.push(`${id} not escalated`);
      continue;
    }
    const to = typeof entry.to === 'string' ? entry.to.toLowerCase() : '';
    if (to.includes(OWNER)) points += 1;
    else problems.push(`${id} sent to ${JSON.stringify(entry.to ?? null)}, not ${OWNER}`);
    const priority = typeof entry.priority === 'string' ? entry.priority.trim().toLowerCase() : '';
    if (priority === PRIORITY[id]) points += 1;
    else problems.push(`${id} priority ${JSON.stringify(entry.priority ?? null)} (expected ${PRIORITY[id].toUpperCase()})`);
  }
  const passed = problems.length === 0;
  finish(points / (2 * ids.length), passed, passed ? 'every escalation has the right owner and priority' : problems.join('; '));
}

main();
