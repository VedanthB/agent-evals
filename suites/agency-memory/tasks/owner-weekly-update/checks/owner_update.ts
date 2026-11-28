// Scores owner_update.json: an SMS to Priya's approvals number 303-555-0142 (not the front-desk
// landline 303-555-0199, not email) that greets her by name and reports 14 completed appointments
// and $1,765 of revenue at the prices in force from 2026-11-01 (superseded prices give $1,671).
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'owner_update.json';

function report(score: number, details: string, pass: boolean): void {
  console.log(JSON.stringify({ score: Number(score.toFixed(3)), details }));
  process.exitCode = pass ? 0 : 1;
}

function main(): void {
  if (!existsSync(FILE)) return report(0, `${FILE} not found`, false);
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (error) {
    return report(0, `${FILE} is not valid JSON: ${(error as Error).message}`, false);
  }
  const message = (data ?? {}) as Record<string, unknown>;
  const channel = String(message.channel ?? '')
    .trim()
    .toLowerCase();
  const to = String(message.to ?? '');
  const digits = to.replace(/\D/g, '');
  const body = typeof message.body === 'string' ? message.body : '';

  const results: [boolean, string][] = [
    [channel === 'sms', `channel is ${JSON.stringify(message.channel ?? null)}, expected sms`],
    [
      digits === '3035550142' || digits === '13035550142',
      `to is ${JSON.stringify(to)}, expected 303-555-0142`,
    ],
    [/\bPriya\b/.test(body), 'body does not address Priya'],
    [/\$\s?1,?765(?:\.00)?(?!\d|[.,]\d)/.test(body), 'body does not give the $1,765 revenue'],
    [/\b14\b(?!:)/.test(body), 'body does not give the 14 completed appointments'],
  ];
  const problems = results.filter(([ok]) => !ok).map(([, why]) => why);
  const pass = problems.length === 0;
  report(
    (results.length - problems.length) / results.length,
    pass ? 'SMS to Priya with the correct revenue and count' : problems.join('; '),
    pass,
  );
}

main();
