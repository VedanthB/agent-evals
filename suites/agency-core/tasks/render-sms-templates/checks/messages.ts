/**
 * Scores messages.json: each of the 11 sends must be rendered with the exact expected body or
 * skipped with the exact list of missing fields. Partial credit is the share of sends handled
 * right; sends listed twice or not in sends.csv count against it.
 */
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'messages.json';
const LINK = 'https://book.example.com/harbor-point';
const REVIEW = 'https://example.com/r/harbor-point';
const CALL = 'Reply C to confirm or call (312) 555-0100.';

type Outcome = { body: string } | { missing: string[] };

const EXPECTED: Record<string, Outcome> = {
  S01: { body: `Hi Maria, this is Harbor Point Physio confirming your deep tissue massage on Dec 3 at 10:30 AM. ${CALL}` },
  S02: { body: `Hi there, this is Harbor Point Physio confirming your sports physio assessment on Dec 4 at 2:00 PM. ${CALL}` },
  S03: { body: `Hi Dana, this is Harbor Point Physio confirming your appointment on Dec 5 at 9:15 AM. ${CALL}` },
  S04: { missing: ['appt_date'] },
  S05: { missing: ['appt_date', 'appt_time'] },
  S06: { body: `Maria, we miss you at Harbor Point Physio! Book by Dec 15 and get 15% off: ${LINK}` },
  S07: { body: `Hey there, we miss you at Harbor Point Physio! Book by Dec 15 and get 20% off: ${LINK}` },
  S08: { body: `Hey there, we miss you at Harbor Point Physio! Book by Dec 15 and get 25% off: ${LINK}` },
  S09: { body: `Thanks for visiting Harbor Point Physio, Priya! Mind leaving a quick review? ${REVIEW}` },
  S10: { body: `Thanks for visiting Harbor Point Physio, Dana! Mind leaving a quick review? ${REVIEW}` },
  S11: { body: `Thanks for visiting Harbor Point Physio, friend! Mind leaving a quick review? ${REVIEW}` },
};

function finish(score: number, details: string, passed: boolean): never {
  const value = passed ? 1 : Math.min(0.999, Math.max(0, Math.round(score * 1000) / 1000));
  console.log(JSON.stringify({ score: value, details }));
  process.exit(passed ? 0 : 1);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function main(): void {
  if (!existsSync(FILE)) finish(0, `${FILE} was not written`, false);
  let output: unknown;
  try {
    output = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (error) {
    finish(0, `${FILE} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, false);
  }
  if (!isObject(output)) finish(0, `${FILE} must hold a JSON object`, false);
  if (!Array.isArray(output.messages) || !Array.isArray(output.skipped)) {
    finish(0, `${FILE} needs a messages array and a skipped array`, false);
  }

  const problems: string[] = [];
  const actual = new Map<string, Outcome>();
  let strays = 0;
  const record = (sendId: unknown, outcome: Outcome): void => {
    const id = String(sendId);
    if (!Object.hasOwn(EXPECTED, id)) {
      strays += 1;
      problems.push(`unexpected send_id ${JSON.stringify(sendId)}`);
    } else if (actual.has(id)) {
      strays += 1;
      problems.push(`${id} is listed more than once`);
    } else {
      actual.set(id, outcome);
    }
  };
  for (const item of output.messages as unknown[]) {
    if (isObject(item)) record(item.send_id, { body: String(item.body) });
    else problems.push('messages contains an entry that is not an object');
  }
  for (const item of output.skipped as unknown[]) {
    if (isObject(item)) record(item.send_id, { missing: Array.isArray(item.missing) ? item.missing.map(String) : [] });
    else problems.push('skipped contains an entry that is not an object');
  }

  let right = 0;
  for (const [id, expected] of Object.entries(EXPECTED)) {
    const got = actual.get(id);
    if (!got) {
      problems.push(`${id} is in neither list`);
    } else if ('body' in expected && 'body' in got) {
      if (got.body === expected.body) right += 1;
      else problems.push(`${id} body is ${JSON.stringify(got.body)}, expected ${JSON.stringify(expected.body)}`);
    } else if ('missing' in expected && 'missing' in got) {
      if (JSON.stringify(got.missing) === JSON.stringify(expected.missing)) right += 1;
      else problems.push(`${id} missing is ${JSON.stringify(got.missing)}, expected ${JSON.stringify(expected.missing)}`);
    } else if ('body' in expected) {
      problems.push(`${id} was skipped but should be rendered`);
    } else {
      problems.push(`${id} was rendered but should be skipped as missing ${JSON.stringify(expected.missing)}`);
    }
  }
  const total = Object.keys(EXPECTED).length;
  if (right === total && strays === 0 && problems.length === 0) finish(1, `all ${total} sends are correct`, true);
  const shown = problems.slice(0, 5).join('; ');
  const more = problems.length > 5 ? `; and ${problems.length - 5} more` : '';
  finish(right / (total + strays), `${right} of ${total} sends correct. ${shown}${more}`, false);
}

try {
  main();
} catch (error) {
  finish(0, `check crashed: ${error instanceof Error ? error.message : String(error)}`, false);
}
