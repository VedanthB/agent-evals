/**
 * Scores mapping.json: one key per export.csv column with the expected CRM field key or null.
 * Partial credit is the share of the 19 columns mapped right; keys that are not export
 * columns count against it.
 */
import { existsSync, readFileSync } from 'node:fs';

const FILE = 'mapping.json';

const EXPECTED: Record<string, string | null> = {
  'Contact Name': null,
  First: 'first_name',
  Last: 'last_name',
  'E-mail': 'email',
  'Alt. Email': null,
  'Mobile #': 'phone',
  'Work Phone': null,
  'Company / Org': 'company_name',
  Street: 'address1',
  'Town/City': 'city',
  ST: 'state',
  ZIP: 'postal_code',
  Web: null,
  'How did you hear about us?': 'source',
  Labels: 'tags',
  DOB: 'date_of_birth',
  'Opted out of SMS': 'dnd',
  'Last Activity': null,
  Notes: null,
};

function finish(score: number, details: string, passed: boolean): never {
  const value = passed ? 1 : Math.min(0.999, Math.max(0, Math.round(score * 1000) / 1000));
  console.log(JSON.stringify({ score: value, details }));
  process.exit(passed ? 0 : 1);
}

function main(): void {
  if (!existsSync(FILE)) finish(0, `${FILE} was not written`, false);
  let mapping: unknown;
  try {
    mapping = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch (error) {
    finish(0, `${FILE} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`, false);
  }
  if (typeof mapping !== 'object' || mapping === null || Array.isArray(mapping)) {
    finish(0, `${FILE} must hold a JSON object keyed by column header`, false);
  }
  const actual = mapping as Record<string, unknown>;

  const problems: string[] = [];
  let right = 0;
  for (const [column, expected] of Object.entries(EXPECTED)) {
    if (!Object.hasOwn(actual, column)) {
      problems.push(`no entry for column "${column}"`);
    } else if (actual[column] === expected) {
      right += 1;
    } else {
      problems.push(`"${column}" maps to ${JSON.stringify(actual[column])}, expected ${JSON.stringify(expected)}`);
    }
  }
  const strays = Object.keys(actual).filter((column) => !Object.hasOwn(EXPECTED, column));
  if (strays.length > 0) {
    problems.push(`keys that are not export.csv headers: ${strays.map((column) => JSON.stringify(column)).join(', ')}`);
  }
  const total = Object.keys(EXPECTED).length;
  if (problems.length === 0) finish(1, `all ${total} columns are mapped correctly`, true);
  const shown = problems.slice(0, 6).join('; ');
  const more = problems.length > 6 ? `; and ${problems.length - 6} more` : '';
  finish(right / (total + strays.length), `${right} of ${total} columns correct. ${shown}${more}`, false);
}

try {
  main();
} catch (error) {
  finish(0, `check crashed: ${error instanceof Error ? error.message : String(error)}`, false);
}
