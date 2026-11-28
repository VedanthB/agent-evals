/**
 * Runs test/quiet-hours.test.ts with node:test, the runner behind `node --test`, and scores the
 * share of its 9 tests that pass. A test file that does not load scores 0.
 */
import { existsSync } from 'node:fs';
import { run } from 'node:test';

const FILE = 'test/quiet-hours.test.ts';
const TESTS = [
  'toMinutes parses H:MM and HH:MM',
  'toClock pads hours and minutes',
  'a daytime window includes its start and excludes its end',
  'an overnight window covers the late evening and the early morning',
  'an overnight window does not cover the daytime',
  'a message outside quiet hours goes out at once',
  'a message queued during lunch waits for the end of the window',
  'a message queued late in the evening waits until the next morning',
  'a message queued after midnight goes out the same morning',
];

interface TestEvent {
  name: string;
  details?: { type?: string; error?: unknown };
}

function finish(score: number, details: string, passed: boolean): never {
  const value = passed ? 1 : Math.min(0.999, Math.max(0, Math.round(score * 1000) / 1000));
  console.log(JSON.stringify({ score: value, details }));
  process.exit(passed ? 0 : 1);
}

/** A short reason for a failed test; node:test wraps the assertion error in `cause`. */
function reason(error: unknown): string {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  if (cause instanceof Error && 'actual' in cause && 'expected' in cause) {
    const actual = JSON.stringify((cause as { actual: unknown }).actual);
    const expected = JSON.stringify((cause as { expected: unknown }).expected);
    return `got ${actual}, expected ${expected}`.slice(0, 200);
  }
  const text = cause instanceof Error ? cause.message : String(cause ?? 'failed');
  return text.split('\n')[0].slice(0, 160);
}

async function main(): Promise<void> {
  if (!existsSync(FILE)) finish(0, `${FILE} is missing`, false);
  const passed = new Set<string>();
  const failed = new Map<string, string>();
  let stderr = '';
  const stream = run({ files: [FILE], concurrency: 1, timeout: 20_000 });
  stream.on('test:pass', (event: TestEvent) => {
    if (event.details?.type !== 'suite') passed.add(event.name);
  });
  stream.on('test:fail', (event: TestEvent) => {
    if (event.details?.type !== 'suite') failed.set(event.name, reason(event.details?.error));
  });
  stream.on('test:stderr', (event: { message?: string }) => {
    stderr += event.message ?? '';
  });
  for await (const _event of stream) {
    // Draining the stream lets the run finish.
  }

  const passing = TESTS.filter((name) => passed.has(name) && !failed.has(name));
  if (passing.length === TESTS.length) finish(1, `all ${TESTS.length} tests pass`, true);

  if (passing.length === 0 && !TESTS.some((name) => failed.has(name))) {
    const line = stderr.split('\n').find((text) => /error/i.test(text)) ?? stderr.split('\n')[0] ?? '';
    finish(0, `${FILE} did not run: ${line.trim().slice(0, 200) || 'no tests reported'}`, false);
  }
  const failing = TESTS.filter((name) => !passing.includes(name)).map(
    (name) => `"${name}" (${failed.get(name) ?? 'did not run'})`,
  );
  finish(
    passing.length / TESTS.length,
    `${passing.length} of ${TESTS.length} tests pass. Failing: ${failing.join('; ')}`,
    false,
  );
}

main().catch((error: unknown) => {
  finish(0, `check crashed: ${error instanceof Error ? error.message : String(error)}`, false);
});
