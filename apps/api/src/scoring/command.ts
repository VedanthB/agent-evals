import { spawn } from 'node:child_process';

export interface CommandRequest {
  command: string;
  cwd: string;
  timeoutMs: number;
  uid?: number;
  gid?: number;
  env?: Record<string, string>;
}

export interface CommandResult {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  durationMs: number;
}

const MAX_OUTPUT_BYTES = 64 * 1024;

/**
 * Runs `sh -c command` in its own process group, kills the group on timeout, and keeps at
 * most 64 KB of each output stream.
 */
export function runCommand(request: CommandRequest): Promise<CommandResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn('sh', ['-c', request.command], {
      cwd: request.cwd,
      detached: true,
      uid: request.uid,
      gid: request.gid,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
        LANG: 'C.UTF-8',
        HOME: request.cwd,
        ...request.env,
      },
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const collect = (append: (text: string) => void) => (chunk: Buffer) =>
      append(chunk.toString('utf8'));
    child.stdout.on(
      'data',
      collect((text) => (stdout = (stdout + text).slice(-MAX_OUTPUT_BYTES))),
    );
    child.stderr.on(
      'data',
      collect((text) => (stderr = (stderr + text).slice(-MAX_OUTPUT_BYTES))),
    );

    const killGroup = (signal: NodeJS.Signals) => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, signal);
      } catch {
        // already gone
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup('SIGKILL');
    }, request.timeoutMs);

    child.once('error', (error) => {
      stderr += `\n[spawn error] ${error.message}`;
    });
    child.once('close', (exitCode, signal) => {
      clearTimeout(timer);
      killGroup('SIGKILL');
      resolve({ exitCode, signal, timedOut, stdout, stderr, durationMs: Date.now() - started });
    });
  });
}
