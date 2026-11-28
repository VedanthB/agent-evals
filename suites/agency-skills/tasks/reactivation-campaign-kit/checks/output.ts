// output-valid: campaign_kit.json has the requested shape,
// {"sms": {"campaignName", "message"}, "email": {"campaignName", "subject"}}, with every
// field a non-empty string. Score = share of the four fields present.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'campaign_kit.json';
const FIELDS: Array<[string, string]> = [
  ['sms', 'campaignName'],
  ['sms', 'message'],
  ['email', 'campaignName'],
  ['email', 'subject'],
];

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
  const missing = FIELDS.filter(([part, field]) => {
    const value = kit[part]?.[field];
    return typeof value !== 'string' || value.trim() === '';
  }).map(([part, field]) => `${part}.${field}`);
  const passed = missing.length === 0;
  finish(
    (FIELDS.length - missing.length) / FIELDS.length,
    passed,
    passed ? 'campaign kit has all four fields' : `missing or empty: ${missing.join(', ')}`,
  );
}

main();
