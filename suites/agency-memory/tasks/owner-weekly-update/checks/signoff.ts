// Scores the account manager's sign-off (USER.md): messages to a client owner end with "- Dana".
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'owner_update.json';

function report(score: number, details: string, pass: boolean): void {
  console.log(JSON.stringify({ score: Number(score.toFixed(3)), details }));
  process.exitCode = pass ? 0 : 1;
}

function main(): void {
  if (!existsSync(FILE)) return report(0, `${FILE} not found`, false);
  let body = '';
  try {
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, unknown>;
    body = typeof data?.body === 'string' ? data.body : '';
  } catch (error) {
    return report(0, `${FILE} is not valid JSON: ${(error as Error).message}`, false);
  }
  const pass = /[-\u2013\u2014]\s*Dana\.?\s*$/.test(body);
  report(
    pass ? 1 : 0,
    pass ? 'signed "- Dana"' : `body ends ${JSON.stringify(body.trim().slice(-30))}, not "- Dana"`,
    pass,
  );
}

main();
