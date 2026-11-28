// campaign-names: playbook section 6 for both channels. A quarter per correct
// underscore-separated part (launch month, client code, channel, objective) in each name;
// a name without exactly four parts earns nothing. Only exact names pass.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'campaign_kit.json';
const EXPECTED: Record<string, string> = {
  sms: '2027-02_TPT_sms_reactivation',
  email: '2027-02_TPT_email_reactivation',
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
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return finish(0, false, `${FILE} is not a JSON object`);
  }

  const kit = data as Record<string, Record<string, unknown> | undefined>;
  const channels = Object.keys(EXPECTED);
  const problems: string[] = [];
  let total = 0;
  for (const channel of channels) {
    const name = kit[channel]?.campaignName;
    if (typeof name !== 'string') {
      problems.push(`${channel}.campaignName is missing`);
      continue;
    }
    const got = name.trim().split('_');
    const want = EXPECTED[channel].split('_');
    if (got.length !== want.length) {
      problems.push(`${channel} ${JSON.stringify(name)}: not four underscore-separated parts (expected ${EXPECTED[channel]})`);
      continue;
    }
    const wrong = want.map((part, i) => (got[i] === part ? null : PART_NAMES[i])).filter(Boolean);
    total += (want.length - wrong.length) / want.length;
    if (wrong.length > 0) problems.push(`${channel} ${JSON.stringify(name)}: wrong ${wrong.join(', ')} (expected ${EXPECTED[channel]})`);
  }
  const passed = problems.length === 0;
  finish(total / channels.length, passed, passed ? 'both campaign names follow the convention' : problems.join('; '));
}

main();
