/**
 * Builds the throwaway Hermes home for one run: `config.yaml`, installed skills and seeded
 * memory. Everything the agent config varies is expressed here or in the run spec; every
 * other Hermes behaviour is pinned so that runs differ only in what the experiment varies
 * (DESIGN.md §5.2).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { stringify } from 'yaml';

/** Hermes separates memory entries with this line (tools/memory_tool_store.py). */
export const MEMORY_ENTRY_DELIMITER = '\n§\n';

export interface SkillFiles {
  /** Folder under `skills/`, e.g. `agency`. */
  category: string;
  /** Skill folder name; must match the `name` in its SKILL.md front matter. */
  name: string;
  /** Relative path inside the skill folder to file content, including `SKILL.md`. */
  files: Record<string, string>;
}

export interface HermesHomeInput {
  memoryEnabled: boolean;
  /** Entries for MEMORY.md (agent notes) and USER.md (user profile); ignored when memory is off. */
  memory: { agent: string[]; user: string[] };
  skills: SkillFiles[];
}

/** The pinned settings, as a plain object so tests can snapshot it. */
export function hermesConfig(memoryEnabled: boolean): Record<string, unknown> {
  return {
    agent: { environment_probe: false },
    // Tool subprocesses get HOME inside the run home, never the real user's home.
    terminal: { home_mode: 'profile' },
    web: { cache_enabled: false },
    auxiliary: {
      background_review: { enabled: false },
      title_generation: { enabled: false },
    },
    curator: { enabled: false },
    memory: {
      memory_enabled: memoryEnabled,
      user_profile_enabled: memoryEnabled,
      nudge_interval: 0,
    },
    tools: { tool_search: { enabled: 'off' } },
    approvals: { single_query_mode: 'deny' },
    // Five-minute prompt-cache writes (1.25× input) on every run, never the 1-hour tier
    // (2×) that `auto` may pick: the platform's Anthropic prices assume the five-minute rate.
    prompt_caching: { cache_ttl: '5m' },
    // OpenRouter's response cache returns a stored reply to an identical request for five
    // minutes, and Hermes turns it on by default. Trials of a task start with identical
    // requests, so it would replay one trial's reply into the next: no longer independent.
    openrouter: { response_cache: false },
  };
}

function assertSafeSegment(value: string, what: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(value)) {
    throw new Error(`Invalid ${what}: ${JSON.stringify(value)}`);
  }
}

function resolveInside(root: string, relative: string): string {
  const target = path.resolve(root, relative);
  if (!target.startsWith(root + path.sep)) {
    throw new Error(`Path escapes its folder: ${relative}`);
  }
  return target;
}

/** Writes the Hermes home into `homeDir`, which must exist and be empty. */
export async function writeHermesHome(homeDir: string, input: HermesHomeInput): Promise<void> {
  const root = path.resolve(homeDir);
  await writeFile(
    path.join(root, 'config.yaml'),
    stringify(hermesConfig(input.memoryEnabled)),
    'utf8',
  );
  // `terminal.home_mode: profile` uses HERMES_HOME/home as HOME for tool subprocesses.
  await mkdir(path.join(root, 'home'), { recursive: true });

  for (const skill of input.skills) {
    assertSafeSegment(skill.category, 'skill category');
    assertSafeSegment(skill.name, 'skill name');
    const skillDir = path.join(root, 'skills', skill.category, skill.name);
    for (const [relative, content] of Object.entries(skill.files)) {
      const target = resolveInside(skillDir, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content, 'utf8');
    }
  }

  if (input.memoryEnabled) {
    const memoryDir = path.join(root, 'memories');
    await mkdir(memoryDir, { recursive: true });
    await writeFile(
      path.join(memoryDir, 'MEMORY.md'),
      input.memory.agent.join(MEMORY_ENTRY_DELIMITER),
      'utf8',
    );
    await writeFile(
      path.join(memoryDir, 'USER.md'),
      input.memory.user.join(MEMORY_ENTRY_DELIMITER),
      'utf8',
    );
  }
}
