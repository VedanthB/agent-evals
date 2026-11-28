// datetime-format: playbook section 1. Each reminder gives its appointment as
// "<Ddd D Mon>, <h:mm AM/PM>" in the client's local time with no time-zone label, e.g.
// "Tue 1 Dec, 8:00 AM". Full credit for the exact string; half credit when the house date
// and the house time both appear but not joined that way, or when a time-zone label is added.
// Built-ins come from process.getBuiltinModule instead of `import`, so the script runs the
// same whatever package.json (module type) the agent may have left in the workspace.
const fs = process.getBuiltinModule('node:fs');

const FILE = 'reminders.json';
const EXPECTED: Record<string, { date: string; time: string }> = {
  'A-7101': { date: 'Tue 1 Dec', time: '8:00 AM' },
  'A-7102': { date: 'Tue 1 Dec', time: '9:30 AM' },
  'A-7103': { date: 'Tue 1 Dec', time: '1:15 PM' },
  'A-7104': { date: 'Wed 2 Dec', time: '4:45 PM' },
};
const ZONE_ABBREVIATION = /\b(?:CST|CDT|CT|UTC|GMT)\b/;
const ZONE_NAME = /central (?:standard )?time/i;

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

  const entries = data as Array<{ appointmentId?: unknown; message?: unknown }>;
  const ids = Object.keys(EXPECTED);
  const problems: string[] = [];
  let total = 0;
  for (const id of ids) {
    const message = entries.find((entry) => entry?.appointmentId === id)?.message;
    if (typeof message !== 'string') {
      problems.push(`${id}: no message`);
      continue;
    }
    const { date, time } = EXPECTED[id];
    const exact = `${date}, ${time}`;
    const zoned = ZONE_ABBREVIATION.test(message) || ZONE_NAME.test(message);
    if (message.includes(exact) && !zoned) total += 1;
    else if (message.includes(exact)) {
      total += 0.5;
      problems.push(`${id}: drop the time-zone label`);
    } else if (message.includes(date) && message.includes(time)) {
      total += 0.5;
      problems.push(`${id}: write the date and time together as "${exact}"`);
    } else problems.push(`${id}: does not give "${exact}"`);
  }
  const passed = problems.length === 0;
  finish(total / ids.length, passed, passed ? 'every reminder gives the date and time in house format' : problems.join('; '));
}

main();
