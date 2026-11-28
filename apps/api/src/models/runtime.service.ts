import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';

const run = promisify(execFile);

export interface RuntimeInfo {
  available: boolean;
  hermes: { version: string; commit: string };
  /** Toolset name to its tools, as the installed Hermes defines them. */
  toolsets: Record<string, string[]> | null;
}

const UNAVAILABLE: RuntimeInfo = {
  available: false,
  hermes: { version: 'unavailable', commit: 'unavailable' },
  toolsets: null,
};

/**
 * What the installed Hermes offers, from `hermes_runner.py --describe`. Read once per
 * process. Outside the app image (plain `pnpm dev` on a laptop) Hermes is absent and the
 * platform still works for everything except running real agents.
 */
@Injectable()
export class RuntimeService {
  private readonly logger = new Logger(RuntimeService.name);
  private info: Promise<RuntimeInfo> | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  describe(): Promise<RuntimeInfo> {
    this.info ??= this.load();
    return this.info;
  }

  private async load(): Promise<RuntimeInfo> {
    const { HERMES_PYTHON: python, RUNNER_PATH: runner } = this.config;
    if (!existsSync(python) || !existsSync(runner)) return UNAVAILABLE;
    try {
      const { stdout } = await run(python, [runner, '--describe'], {
        timeout: 60_000,
        maxBuffer: 4 * 1024 * 1024,
      });
      const parsed = JSON.parse(stdout) as {
        hermes: RuntimeInfo['hermes'];
        toolsets: Record<string, string[]>;
      };
      return { available: true, hermes: parsed.hermes, toolsets: parsed.toolsets };
    } catch (error) {
      this.logger.error(`Hermes runtime check failed: ${String(error)}`);
      return UNAVAILABLE;
    }
  }
}
