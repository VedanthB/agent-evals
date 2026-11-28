/**
 * Loads suites, tasks, agent configs and skills from the catalog folder and validates them.
 * Pure file-system code with no database, so tests and the self-test can use it directly.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import {
  AgentConfigDefinitionSchema,
  SkillFrontMatterSchema,
  SuiteDefinitionSchema,
  TaskDefinitionSchema,
  type AgentConfigDefinition,
  type FileMap,
  type SuiteDefinition,
  type TaskDefinition,
  type TaskFiles,
} from '@agent-evals/contracts';
import { contentHash, readFileMap } from './file-map.js';

export interface LoadedTask {
  /** `<suite>/<task>`. */
  id: string;
  definition: TaskDefinition;
  files: TaskFiles;
  contentHash: string;
}

export interface LoadedSuite {
  definition: SuiteDefinition;
  sourcePath: string;
  contentHash: string;
  tasks: LoadedTask[];
}

export interface LoadedSkill {
  id: string;
  name: string;
  description: string;
  category: string;
  files: FileMap;
  contentHash: string;
}

export interface LoadedConfig {
  definition: AgentConfigDefinition;
  contentHash: string;
}

export interface Catalog {
  suites: LoadedSuite[];
  configs: LoadedConfig[];
  skills: LoadedSkill[];
}

/** Every problem found in the catalog, reported together. */
export class CatalogError extends Error {
  constructor(readonly problems: string[]) {
    super(`The catalog has ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  }
}

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

async function listDirectories(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

async function readYaml<T>(
  file: string,
  schema: z.ZodType<T>,
  problems: string[],
  label: string,
): Promise<T | null> {
  let raw: unknown;
  try {
    raw = parseYaml(await readFile(file, 'utf8'));
  } catch (error) {
    problems.push(
      `${label}: cannot read YAML (${error instanceof Error ? error.message : String(error)})`,
    );
    return null;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    problems.push(`${label}:\n${z.prettifyError(parsed.error)}`);
    return null;
  }
  return parsed.data;
}

async function loadSuite(
  suitesDir: string,
  folder: string,
  problems: string[],
): Promise<LoadedSuite | null> {
  const suiteDir = path.join(suitesDir, folder);
  const definition = await readYaml(
    path.join(suiteDir, 'suite.yaml'),
    SuiteDefinitionSchema,
    problems,
    `suites/${folder}/suite.yaml`,
  );
  if (!definition) return null;
  if (definition.id !== folder)
    problems.push(`suites/${folder}/suite.yaml: id "${definition.id}" must match its folder`);

  const tasks: LoadedTask[] = [];
  for (const taskFolder of await listDirectories(path.join(suiteDir, 'tasks'))) {
    const taskDir = path.join(suiteDir, 'tasks', taskFolder);
    const label = `suites/${folder}/tasks/${taskFolder}/task.yaml`;
    const task = await readYaml(
      path.join(taskDir, 'task.yaml'),
      TaskDefinitionSchema,
      problems,
      label,
    );
    if (!task) continue;
    if (task.id !== taskFolder) problems.push(`${label}: id "${task.id}" must match its folder`);
    const checkIds = task.checks.map((check) => check.id);
    const duplicates = checkIds.filter((id, index) => checkIds.indexOf(id) !== index);
    if (duplicates.length > 0)
      problems.push(`${label}: duplicate check ids ${[...new Set(duplicates)].join(', ')}`);
    try {
      const files: TaskFiles = {
        fixtures: await readFileMap(path.join(taskDir, 'fixtures')),
        checks: await readFileMap(path.join(taskDir, 'checks')),
        solution: await readFileMap(path.join(taskDir, 'solution')),
      };
      tasks.push({
        id: `${definition.id}/${task.id}`,
        definition: task,
        files,
        contentHash: contentHash({ task, files }),
      });
    } catch (error) {
      problems.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (tasks.length === 0) problems.push(`suites/${folder}: no valid tasks`);

  return {
    definition,
    sourcePath: suiteDir,
    contentHash: contentHash({ definition, tasks: tasks.map((task) => task.contentHash) }),
    tasks,
  };
}

async function loadSkill(
  skillsDir: string,
  folder: string,
  problems: string[],
): Promise<LoadedSkill | null> {
  const label = `library/skills/${folder}/SKILL.md`;
  let files: FileMap;
  try {
    files = await readFileMap(path.join(skillsDir, folder));
  } catch (error) {
    problems.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
  const skillFile = files['SKILL.md'];
  if (!skillFile || skillFile.encoding !== 'utf8') {
    problems.push(`${label}: missing or not text`);
    return null;
  }
  const match = FRONT_MATTER.exec(skillFile.content);
  if (!match) {
    problems.push(`${label}: missing YAML front matter`);
    return null;
  }
  const parsed = SkillFrontMatterSchema.safeParse(parseYaml(match[1] ?? ''));
  if (!parsed.success) {
    problems.push(`${label}:\n${z.prettifyError(parsed.error)}`);
    return null;
  }
  if (parsed.data.name !== folder)
    problems.push(`${label}: name "${parsed.data.name}" must match its folder`);
  return {
    id: folder,
    name: parsed.data.name,
    description: parsed.data.description,
    category: parsed.data.metadata?.hermes?.category ?? 'general',
    files,
    contentHash: contentHash(files),
  };
}

/** Loads and validates everything; throws a {@link CatalogError} listing every problem. */
export async function loadCatalog(catalogDir: string): Promise<Catalog> {
  const problems: string[] = [];
  const suitesDir = path.join(catalogDir, 'suites');
  const skillsDir = path.join(catalogDir, 'library', 'skills');
  const configsDir = path.join(catalogDir, 'configs');

  const suites: LoadedSuite[] = [];
  for (const folder of await listDirectories(suitesDir)) {
    const suite = await loadSuite(suitesDir, folder, problems);
    if (suite) suites.push(suite);
  }

  const skills: LoadedSkill[] = [];
  for (const folder of await listDirectories(skillsDir)) {
    const skill = await loadSkill(skillsDir, folder, problems);
    if (skill) skills.push(skill);
  }
  const skillIds = new Set(skills.map((skill) => skill.id));

  const configs: LoadedConfig[] = [];
  let configFiles: string[] = [];
  try {
    configFiles = (await readdir(configsDir)).filter((name) => name.endsWith('.yaml')).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  for (const file of configFiles) {
    const label = `configs/${file}`;
    const definition = await readYaml(
      path.join(configsDir, file),
      AgentConfigDefinitionSchema,
      problems,
      label,
    );
    if (!definition) continue;
    if (`${definition.id}.yaml` !== file)
      problems.push(`${label}: id "${definition.id}" must match the file name`);
    for (const skill of definition.skills) {
      if (!skillIds.has(skill)) problems.push(`${label}: unknown skill "${skill}"`);
    }
    configs.push({ definition, contentHash: contentHash(definition) });
  }

  if (problems.length > 0) throw new CatalogError(problems);
  return { suites, configs, skills };
}
