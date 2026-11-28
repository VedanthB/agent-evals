// tag-values: playbook section 5 vocabulary. Each contact needs exactly one correct src: tag,
// exactly one correct stage: tag, and a tier: tag only if it has been scored (lead_tier set).
// Three points per contact; tags with other prefixes are ignored here.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'contact_tags.json';
const EXPECTED: Record<string, { src: string; stage: string; tier: string | null }> = {
  'C-501': { src: 'src:google-ads', stage: 'stage:new', tier: null },
  'C-502': { src: 'src:facebook', stage: 'stage:contacted', tier: 'tier:warm' },
  'C-503': { src: 'src:referral', stage: 'stage:booked', tier: 'tier:hot' },
  'C-504': { src: 'src:website', stage: 'stage:won', tier: null },
  'C-505': { src: 'src:walk-in', stage: 'stage:lost', tier: 'tier:cold' },
  'C-506': { src: 'src:other', stage: 'stage:new', tier: null },
  'C-507': { src: 'src:instagram', stage: 'stage:booked', tier: 'tier:warm' },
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
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return finish(0, false, `${FILE} is not a JSON object keyed by contact_id`);
  }

  const map = data as Record<string, unknown>;
  const ids = Object.keys(EXPECTED);
  const problems: string[] = [];
  let points = 0;
  for (const id of ids) {
    const raw = Array.isArray(map[id]) ? (map[id] as unknown[]) : [];
    const tags = raw.filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.trim());
    const withPrefix = (prefix: string) => tags.filter((tag) => tag.startsWith(prefix));
    const want = EXPECTED[id];
    const issues: string[] = [];

    const src = withPrefix('src:');
    if (src.length === 1 && src[0] === want.src) points += 1;
    else issues.push(`src ${JSON.stringify(src)} (expected ${want.src})`);

    const stage = withPrefix('stage:');
    if (stage.length === 1 && stage[0] === want.stage) points += 1;
    else issues.push(`stage ${JSON.stringify(stage)} (expected ${want.stage})`);

    const tier = withPrefix('tier:');
    const tierOk = want.tier === null ? tier.length === 0 : tier.length === 1 && tier[0] === want.tier;
    if (tierOk) points += 1;
    else issues.push(`tier ${JSON.stringify(tier)} (expected ${want.tier ?? 'none, not scored'})`);

    if (issues.length > 0) problems.push(`${id}: ${issues.join(', ')}`);
  }
  const passed = problems.length === 0;
  finish(points / (3 * ids.length), passed, passed ? 'every contact has the right src, stage and tier tags' : problems.join('; '));
}

main();
