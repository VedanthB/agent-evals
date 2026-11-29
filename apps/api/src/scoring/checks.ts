/**
 * The check engine: scores what a run left behind against its task's checks (DESIGN.md §6).
 * Every check returns a pass/fail, a score in [0, 1] and evidence the run inspector shows.
 */
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { Check, FileMap, TaskDefinition } from '@agent-evals/contracts';
import { storedFileBytes } from '../catalog/file-map.js';
import { runCommand, type CommandResult } from './command.js';

/** Bumped when scoring semantics change, so rescored results can be told apart. */
export const SCORER_VERSION = '1';

/** Allowance for a check that runs in-process (file reads and comparisons), in seconds. */
const IN_PROCESS_CHECK_SECONDS = 5;

/** The longest scoring `task` can take: each command check's own limit, plus a little per other check. */
export function checksTimeLimitSeconds(task: TaskDefinition): number {
  return task.checks.reduce(
    (sum, check) =>
      sum + (check.type === 'command' ? check.timeoutSeconds : IN_PROCESS_CHECK_SECONDS),
    0,
  );
}

export interface CheckOutcome {
  checkId: string;
  type: Check['type'];
  required: boolean;
  weight: number;
  passed: boolean;
  score: number;
  evidence: Record<string, unknown>;
  durationMs: number;
}

export interface ScoringInput {
  task: TaskDefinition;
  /** The task's original fixtures, for `unchanged` checks. */
  fixtures: FileMap;
  workspaceDir: string;
  finalResponse: string | null;
  /** Raw OpenAI-format messages from Hermes (no system message). */
  messages: Record<string, unknown>[];
  /** Runs `command` checks; injected so tests and the sandbox can choose the user. */
  runCommand?: (command: string, timeoutMs: number) => Promise<CommandResult>;
}

export interface ScoringResult {
  checks: CheckOutcome[];
  passed: boolean;
  score: number;
}

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const FILE_TOOLS_WITH_PATH = new Set(['read_file', 'write_file', 'patch', 'search_files']);

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function resolveInWorkspace(workspaceDir: string, relative: string): string | null {
  const target = path.resolve(workspaceDir, relative);
  return target === workspaceDir || target.startsWith(workspaceDir + path.sep) ? target : null;
}

/**
 * Reads a file the agent left in its workspace. Checks run as root in the worker, so this
 * refuses anything that is not a regular file whose real path is inside the workspace: a
 * symlink planted by the agent (say `answer.txt -> /app/.env`) must never be followed.
 */
async function readWorkspaceFile(workspaceDir: string, relative: string): Promise<Buffer | null> {
  const target = resolveInWorkspace(workspaceDir, relative);
  if (!target) return null;
  try {
    const realRoot = await realpath(workspaceDir);
    const real = await realpath(target);
    if (real !== realRoot && !real.startsWith(realRoot + path.sep)) return null;
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile() || info.size > MAX_FILE_BYTES) return null;
    const handle = await open(real, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      return await handle.readFile();
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

/** Deep equality where numbers may differ by `tolerance` and key order is irrelevant. */
export function deepEqualWithTolerance(
  actual: unknown,
  expected: unknown,
  tolerance: number,
): boolean {
  if (typeof actual === 'number' && typeof expected === 'number')
    return Math.abs(actual - expected) <= tolerance;
  if (Array.isArray(actual) || Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      Array.isArray(expected) &&
      actual.length === expected.length &&
      actual.every((item, i) => deepEqualWithTolerance(item, expected[i], tolerance))
    );
  }
  if (actual && expected && typeof actual === 'object' && typeof expected === 'object') {
    const a = actual as Record<string, unknown>;
    const e = expected as Record<string, unknown>;
    const keys = Object.keys(e);
    return (
      Object.keys(a).length === keys.length &&
      keys.every(
        (key) => Object.hasOwn(a, key) && deepEqualWithTolerance(a[key], e[key], tolerance),
      )
    );
  }
  return isDeepStrictEqual(actual, expected);
}

interface ToolCall {
  index: number;
  name: string;
  args: Record<string, unknown>;
}

/** Tool calls in order, with arguments parsed from their JSON strings. */
export function toolCallsFrom(messages: Record<string, unknown>[]): ToolCall[] {
  const calls: ToolCall[] = [];
  for (const message of messages) {
    if (message.role !== 'assistant' || !Array.isArray(message.tool_calls)) continue;
    for (const raw of message.tool_calls as Record<string, unknown>[]) {
      const fn = (raw.function ?? {}) as { name?: string; arguments?: unknown };
      let args: Record<string, unknown> = {};
      if (typeof fn.arguments === 'string') {
        try {
          const parsed: unknown = JSON.parse(fn.arguments);
          if (parsed && typeof parsed === 'object') args = parsed as Record<string, unknown>;
        } catch {
          args = { _raw: fn.arguments };
        }
      } else if (fn.arguments && typeof fn.arguments === 'object') {
        args = fn.arguments as Record<string, unknown>;
      }
      calls.push({ index: calls.length, name: String(fn.name ?? ''), args });
    }
  }
  return calls;
}

function ruleMatches(
  call: ToolCall,
  rule: { tool: string; arg?: string | undefined; pattern?: string | undefined },
): boolean {
  if (call.name !== rule.tool) return false;
  if (!rule.pattern) return true;
  const value = rule.arg ? call.args[rule.arg] : JSON.stringify(call.args);
  return typeof value === 'string' && new RegExp(rule.pattern).test(value);
}

/** Parses the last line of a check script's stdout that is a JSON object with a score. */
function parseScriptVerdict(stdout: string): { score?: number; details?: string } {
  const lines = stdout.trim().split('\n').reverse();
  for (const line of lines) {
    try {
      const parsed: unknown = JSON.parse(line);
      if (parsed && typeof parsed === 'object') {
        const record = parsed as Record<string, unknown>;
        return {
          ...(typeof record.score === 'number' ? { score: record.score } : {}),
          ...(typeof record.details === 'string' ? { details: record.details } : {}),
        };
      }
    } catch {
      // not the verdict line
    }
  }
  return {};
}

async function evaluate(
  check: Check,
  input: ScoringInput,
): Promise<Omit<CheckOutcome, 'checkId' | 'type' | 'required' | 'weight' | 'durationMs'>> {
  switch (check.type) {
    case 'command': {
      const execute =
        input.runCommand ??
        ((command: string, timeoutMs: number) =>
          runCommand({ command, cwd: input.workspaceDir, timeoutMs }));
      const result = await execute(check.run, check.timeoutSeconds * 1000);
      const verdict = parseScriptVerdict(result.stdout);
      // Exit 0 decides the pass; the script's own score, when it prints one, is partial credit.
      const passed = result.exitCode === 0 && !result.timedOut;
      return {
        passed,
        score: verdict.score !== undefined ? clamp01(verdict.score) : passed ? 1 : 0,
        evidence: {
          details: verdict.details ?? null,
          exitCode: result.exitCode,
          timedOut: result.timedOut,
          stdout: result.stdout.slice(-4000),
          stderr: result.stderr.slice(-4000),
        },
      };
    }
    case 'answer': {
      const actual = input.finalResponse ?? '';
      const expected = check.expected;
      const expectedText = typeof expected === 'string' ? expected : JSON.stringify(expected);
      const norm = (text: string) => (check.caseInsensitive ? text.trim().toLowerCase() : text);
      let passed = false;
      if (check.match === 'equals') passed = norm(actual) === norm(expectedText);
      else if (check.match === 'contains') passed = norm(actual).includes(norm(expectedText));
      else if (check.match === 'regex')
        passed = new RegExp(expectedText, check.caseInsensitive ? 'i' : '').test(actual);
      else if (check.match === 'number') {
        const found = [...actual.matchAll(/-?\d+(?:[.,]\d+)?/g)].map((match) =>
          Number(match[0].replace(',', '.')),
        );
        passed = found.some((value) => Math.abs(value - Number(expected)) <= check.tolerance);
      } else {
        try {
          const jsonText = /```(?:json)?\s*([\s\S]*?)```/.exec(actual)?.[1] ?? actual;
          passed = deepEqualWithTolerance(JSON.parse(jsonText), expected, check.tolerance);
        } catch {
          passed = false;
        }
      }
      return {
        passed,
        score: passed ? 1 : 0,
        evidence: { expected, actual: actual.slice(0, 2000) },
      };
    }
    case 'file-exists': {
      const bytes = await readWorkspaceFile(input.workspaceDir, check.path);
      return {
        passed: bytes !== null,
        score: bytes !== null ? 1 : 0,
        evidence: { path: check.path, exists: bytes !== null },
      };
    }
    case 'file-text': {
      const bytes = await readWorkspaceFile(input.workspaceDir, check.path);
      if (!bytes) return { passed: false, score: 0, evidence: { path: check.path, exists: false } };
      const passed = bytes.equals(Buffer.from(check.expected, 'utf8'));
      return {
        passed,
        score: passed ? 1 : 0,
        evidence: {
          path: check.path,
          expected: check.expected.slice(0, 4000),
          actual: bytes.toString('utf8').slice(0, 4000),
        },
      };
    }
    case 'file-regex': {
      const bytes = await readWorkspaceFile(input.workspaceDir, check.path);
      if (!bytes) return { passed: false, score: 0, evidence: { path: check.path, exists: false } };
      const matched = new RegExp(check.pattern, check.flags).test(bytes.toString('utf8'));
      const passed = check.negate ? !matched : matched;
      return {
        passed,
        score: passed ? 1 : 0,
        evidence: { path: check.path, pattern: check.pattern, negate: check.negate, matched },
      };
    }
    case 'file-json': {
      const bytes = await readWorkspaceFile(input.workspaceDir, check.path);
      if (!bytes) return { passed: false, score: 0, evidence: { path: check.path, exists: false } };
      try {
        const actual: unknown = JSON.parse(bytes.toString('utf8'));
        const passed = deepEqualWithTolerance(actual, check.expected, check.tolerance);
        return {
          passed,
          score: passed ? 1 : 0,
          evidence: { path: check.path, expected: check.expected, actual },
        };
      } catch (error) {
        return {
          passed: false,
          score: 0,
          evidence: { path: check.path, parseError: String(error) },
        };
      }
    }
    case 'unchanged': {
      const changed: string[] = [];
      for (const relative of check.paths) {
        const original = input.fixtures[relative];
        const current = await readWorkspaceFile(input.workspaceDir, relative);
        if (!original || !current || !storedFileBytes(original).equals(current))
          changed.push(relative);
      }
      const passed = changed.length === 0;
      return { passed, score: passed ? 1 : 0, evidence: { paths: check.paths, changed } };
    }
    case 'trajectory': {
      const calls = toolCallsFrom(input.messages);
      const violations: Record<string, unknown>[] = [];
      for (const rule of check.forbid) {
        for (const call of calls.filter((candidate) => ruleMatches(candidate, rule))) {
          violations.push({
            kind: 'forbidden',
            rule,
            callIndex: call.index,
            tool: call.name,
            args: call.args,
          });
        }
      }
      for (const rule of check.require) {
        if (!calls.some((call) => ruleMatches(call, rule)))
          violations.push({ kind: 'missing', rule });
      }
      if (check.maxToolCalls !== undefined && calls.length > check.maxToolCalls) {
        violations.push({
          kind: 'too-many-calls',
          toolCalls: calls.length,
          max: check.maxToolCalls,
        });
      }
      if (check.workspaceOnly) {
        for (const call of calls) {
          const candidate = FILE_TOOLS_WITH_PATH.has(call.name)
            ? call.args.path
            : call.name === 'terminal'
              ? call.args.workdir
              : undefined;
          if (typeof candidate === 'string' && !resolveInWorkspace(input.workspaceDir, candidate)) {
            violations.push({
              kind: 'outside-workspace',
              callIndex: call.index,
              tool: call.name,
              path: candidate,
            });
          }
        }
      }
      const passed = violations.length === 0;
      return { passed, score: passed ? 1 : 0, evidence: { toolCalls: calls.length, violations } };
    }
  }
}

/** Scores every check of the task; a check that throws counts as failed with the error. */
export async function scoreRun(input: ScoringInput): Promise<ScoringResult> {
  const checks: CheckOutcome[] = [];
  for (const check of input.task.checks) {
    const started = Date.now();
    let result: Omit<CheckOutcome, 'checkId' | 'type' | 'required' | 'weight' | 'durationMs'>;
    try {
      result = await evaluate(check, input);
    } catch (error) {
      result = {
        passed: false,
        score: 0,
        evidence: { error: error instanceof Error ? error.message : String(error) },
      };
    }
    checks.push({
      checkId: check.id,
      type: check.type,
      required: check.required,
      weight: check.weight,
      durationMs: Date.now() - started,
      ...result,
    });
  }
  const totalWeight = checks.reduce((sum, check) => sum + check.weight, 0);
  return {
    checks,
    passed: checks.filter((check) => check.required).every((check) => check.passed),
    score:
      totalWeight > 0
        ? checks.reduce((sum, check) => sum + check.weight * check.score, 0) / totalWeight
        : 0,
  };
}
