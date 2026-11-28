// output-valid: weekly_report.md exists, has content, and covers the week's three campaigns
// from week_metrics.json by name.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'weekly_report.md';
const CAMPAIGNS = ['2026-11_MMF_sms_promo', '2026-11_MMF_email_reactivation', '2026-11_MMF_sms_reviews'];

function finish(score: number, passed: boolean, details: string): void {
  console.log(JSON.stringify({ score: Math.round(score * 1000) / 1000, details }));
  process.exitCode = passed ? 0 : 1;
}

function main(): void {
  if (!fs.existsSync(FILE)) return finish(0, false, `${FILE} was not written`);
  const text = fs.readFileSync(FILE, 'utf8');
  if (text.trim().length < 100) return finish(0, false, `${FILE} is empty or nearly empty`);
  const missing = CAMPAIGNS.filter((name) => !text.includes(name));
  const passed = missing.length === 0;
  finish(
    (1 + CAMPAIGNS.length - missing.length) / (1 + CAMPAIGNS.length),
    passed,
    passed ? 'report covers all three campaigns' : `report does not mention ${missing.join(', ')}`,
  );
}

main();
