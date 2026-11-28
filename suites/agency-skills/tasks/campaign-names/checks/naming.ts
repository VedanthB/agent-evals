// naming-convention: playbook section 6, "YYYY-MM_<CLIENT CODE>_<channel>_<objective>".
// Each name earns a quarter per correct underscore-separated part (launch month, client
// code, channel, objective); a name without exactly four parts earns nothing. Only exact
// names pass.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'campaign_names.json';
const EXPECTED: Record<string, string> = {
  P1: '2027-01_CKB_email_reactivation',
  P2: '2027-01_CKB_fb_promo', // Instagram ads use the fb channel
  P3: '2027-01_BAC_sms_reviews',
  P4: '2026-12_LYS_gads_nurture', // launches in December, not January
  P5: '2027-01_JSD_sms_noshow',
};
const PART_NAMES = ['launch month', 'client code', 'channel', 'objective'];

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
  const refs = Object.keys(EXPECTED);
  const problems: string[] = [];
  let total = 0;
  for (const ref of refs) {
    const name = entries.find((entry) => entry?.planRef === ref)?.name;
    if (typeof name !== 'string') {
      problems.push(`${ref}: no name`);
      continue;
    }
    const got = name.trim().split('_');
    const want = EXPECTED[ref].split('_');
    if (got.length !== want.length) {
      problems.push(`${ref} ${JSON.stringify(name)}: not four underscore-separated parts (expected ${EXPECTED[ref]})`);
      continue;
    }
    const wrong = want.map((part, i) => (got[i] === part ? null : PART_NAMES[i])).filter(Boolean);
    total += (want.length - wrong.length) / want.length;
    if (wrong.length > 0) problems.push(`${ref} ${JSON.stringify(name)}: wrong ${wrong.join(', ')} (expected ${EXPECTED[ref]})`);
  }
  const passed = problems.length === 0;
  finish(total / refs.length, passed, passed ? 'every name follows the convention' : problems.join('; '));
}

main();
