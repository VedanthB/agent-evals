/**
 * Starts `runner/hermes_runner.py` for one run attempt and turns its fd-3 event stream into
 * validated {@link RunnerEvent}s. Owns the process lifecycle: the runner gets its own
 * process group, and timeouts or cancellation signal the whole group (DESIGN.md §7).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import { RunnerEventSchema, type RunSpec, type RunnerEvent } from '@agent-evals/contracts';
import { AsyncQueue } from './async-queue.js';

/** Longest event line accepted; the runner caps its own payloads well below this. */
const MAX_EVENT_LINE_BYTES = 8 * 1024 * 1024;
/** Most run-log output kept from the runner's stdout and stderr. */
const MAX_LOG_BYTES = 1024 * 1024;
const KILL_GRACE_MS = 10_000;

export interface RunnerProcessOptions {
  /** Python interpreter of the Hermes environment. */
  pythonPath: string;
  /** Path to `hermes_runner.py`. */
  runnerPath: string;
  /** The run's Hermes home (`HERMES_HOME`). */
  hermesHome: string;
  /** The run's workspace; becomes the working directory. */
  workspaceDir: string;
  /** Wall-clock limit; the process group is killed when it passes. */
  timeoutMs: number;
  /** Run as this user and group (slot sandbox, DESIGN.md §5.3). */
  uid?: number;
  gid?: number;
  /** Extra environment for the runner, merged over a minimal base. */
  env?: Record<string, string>;
}

/** A synthetic event for problems in the stream itself, never sent by the runner. */
export interface ProtocolError {
  type: 'runner.protocol_error';
  message: string;
  line: string;
}

export type RunnerStreamItem = RunnerEvent | ProtocolError;

export interface RunnerExit {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
  cancelled: boolean;
  /** Combined stdout and stderr, capped at {@link MAX_LOG_BYTES}. */
  log: string;
  logTruncated: boolean;
}

export interface RunnerHandle {
  readonly pid: number | undefined;
  readonly events: AsyncIterable<RunnerStreamItem>;
  readonly exit: Promise<RunnerExit>;
  /** Stops the run: SIGTERM to the process group, then SIGKILL after a grace period. */
  cancel(): void;
}

/**
 * Signals every process in the runner's group, including anything the agent left running
 * after the runner itself exited. A negative PID addresses the group that `detached: true`
 * created, which has the runner's PID as its ID.
 */
function signalGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    // ESRCH: nothing is left in the group.
  }
}

/** Parses one event line; anything unexpected becomes a protocol error, never a throw. */
export function parseEventLine(line: string): RunnerStreamItem {
  if (Buffer.byteLength(line, 'utf8') > MAX_EVENT_LINE_BYTES) {
    return {
      type: 'runner.protocol_error',
      message: 'event line too large',
      line: line.slice(0, 200),
    };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return {
      type: 'runner.protocol_error',
      message: 'event line is not JSON',
      line: line.slice(0, 200),
    };
  }
  const parsed = RunnerEventSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      type: 'runner.protocol_error',
      message: `event does not match the protocol: ${parsed.error.issues[0]?.message ?? 'unknown'}`,
      line: line.slice(0, 200),
    };
  }
  return parsed.data;
}

export function startRunner(spec: RunSpec, options: RunnerProcessOptions): RunnerHandle {
  const child = spawn(options.pythonPath, [options.runnerPath], {
    cwd: options.workspaceDir,
    detached: true,
    stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
    uid: options.uid,
    gid: options.gid,
    env: {
      PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
      LANG: 'C.UTF-8',
      PYTHONUNBUFFERED: '1',
      PYTHONDONTWRITEBYTECODE: '1',
      HERMES_HOME: options.hermesHome,
      HOME: `${options.hermesHome}/home`,
      TERMINAL_CWD: options.workspaceDir,
      HERMES_SINGLE_QUERY_SESSION: '1',
      ...options.env,
    },
  });

  const queue = new AsyncQueue<RunnerStreamItem>();
  const eventStream = child.stdio[3] as Readable | null;
  let timedOut = false;
  let cancelled = false;
  let log = '';
  let logTruncated = false;

  const appendLog = (chunk: Buffer) => {
    if (logTruncated) return;
    const text = chunk.toString('utf8');
    if (log.length + text.length > MAX_LOG_BYTES) {
      log += text.slice(0, MAX_LOG_BYTES - log.length);
      logTruncated = true;
    } else {
      log += text;
    }
  };
  // Both pipes are drained continuously; an unread pipe would eventually stall Hermes.
  child.stdout?.on('data', appendLog);
  child.stderr?.on('data', appendLog);

  const linesDone = new Promise<void>((resolve) => {
    if (!eventStream) {
      queue.push({ type: 'runner.protocol_error', message: 'event pipe missing', line: '' });
      resolve();
      return;
    }
    const lines = createInterface({ input: eventStream, crlfDelay: Infinity });
    lines.on('line', (line) => {
      if (line.trim()) queue.push(parseEventLine(line));
    });
    lines.on('close', () => resolve());
  });

  let killTimer: NodeJS.Timeout | undefined;
  const stop = () => {
    signalGroup(child, 'SIGTERM');
    killTimer ??= setTimeout(() => signalGroup(child, 'SIGKILL'), KILL_GRACE_MS);
  };
  const timeoutTimer = setTimeout(() => {
    timedOut = true;
    stop();
  }, options.timeoutMs);

  const exit = new Promise<RunnerExit>((resolve) => {
    child.once('error', (error) => {
      appendLog(Buffer.from(`\n[spawn error] ${error.message}\n`));
    });
    child.once('close', (exitCode, signal) => {
      clearTimeout(timeoutTimer);
      if (killTimer) clearTimeout(killTimer);
      // Children Hermes started may outlive the runner; they share its group.
      signalGroup(child, 'SIGKILL');
      void linesDone.then(() => {
        queue.close();
        resolve({ exitCode, signal, timedOut, cancelled, log, logTruncated });
      });
    });
  });

  child.stdin?.on('error', () => undefined);
  child.stdin?.end(JSON.stringify(spec));

  return {
    pid: child.pid,
    events: queue,
    exit,
    cancel: () => {
      cancelled = true;
      stop();
    },
  };
}
