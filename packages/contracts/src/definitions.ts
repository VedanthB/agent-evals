/**
 * Definitions authored as YAML files: suites, tasks, checks, agent configs and skills.
 *
 * Layout on disk:
 *
 * ```
 * suites/<suite>/suite.yaml
 * suites/<suite>/tasks/<task>/task.yaml
 * suites/<suite>/tasks/<task>/fixtures/   copied into the workspace before the run
 * suites/<suite>/tasks/<task>/checks/     copied in after the agent has stopped
 * suites/<suite>/tasks/<task>/solution/   reference result, overlaid on the fixtures
 * configs/<config>.yaml
 * library/skills/<skill>/SKILL.md (+ any supporting files)
 * ```
 */
import { z } from 'zod';

/** Lower-case words joined by hyphens: `sms-follow-up`. */
export const SlugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'use lower-case words separated by hyphens');

/** A path inside a task folder or workspace: relative, no `..`, no absolute paths. */
export const RelativePathSchema = z
  .string()
  .min(1)
  .refine((value) => !value.startsWith('/') && !value.split('/').includes('..'), {
    message: 'must be a relative path inside the folder',
  });

const checkBase = {
  id: SlugSchema,
  /** A task passes only when every required check passes. */
  required: z.boolean().default(true),
  /** Weight in the task's score (weighted mean of check scores). */
  weight: z.number().positive().default(1),
  /** Shown in the run inspector next to the result. */
  description: z.string().optional(),
};

/** Runs a script with the workspace as working directory; exit 0 passes. */
export const CommandCheckSchema = z.object({
  ...checkBase,
  type: z.literal('command'),
  /** Executed with `sh -c`; scripts live in the task's `checks/` folder. */
  run: z.string().min(1),
  timeoutSeconds: z.number().int().positive().max(300).default(60),
});

/** Checks the agent's final reply. */
export const AnswerCheckSchema = z.object({
  ...checkBase,
  type: z.literal('answer'),
  match: z.enum(['equals', 'contains', 'regex', 'number', 'json']),
  expected: z.union([
    z.string(),
    z.number(),
    z.record(z.string(), z.unknown()),
    z.array(z.unknown()),
  ]),
  /** For `number`: allowed absolute difference. */
  tolerance: z.number().nonnegative().default(0),
  /** For `equals` and `contains`: ignore case and surrounding whitespace. */
  caseInsensitive: z.boolean().default(true),
});

export const FileExistsCheckSchema = z.object({
  ...checkBase,
  type: z.literal('file-exists'),
  path: RelativePathSchema,
});

export const FileTextCheckSchema = z.object({
  ...checkBase,
  type: z.literal('file-text'),
  path: RelativePathSchema,
  expected: z.string(),
});

export const FileRegexCheckSchema = z.object({
  ...checkBase,
  type: z.literal('file-regex'),
  path: RelativePathSchema,
  pattern: z.string().min(1),
  flags: z
    .string()
    .regex(/^[imsu]*$/)
    .default(''),
  /** Pass when the pattern does NOT match, e.g. a forbidden phrase. */
  negate: z.boolean().default(false),
});

export const FileJsonCheckSchema = z.object({
  ...checkBase,
  type: z.literal('file-json'),
  path: RelativePathSchema,
  /** Deep-equal comparison; object key order does not matter. */
  expected: z.unknown(),
  /** Numbers may differ by at most this much. */
  tolerance: z.number().nonnegative().default(0),
});

/** Files whose content must not change, e.g. the tests in a bug-fix task. */
export const UnchangedCheckSchema = z.object({
  ...checkBase,
  type: z.literal('unchanged'),
  paths: z.array(RelativePathSchema).min(1),
});

export const ToolRuleSchema = z.object({
  /** Hermes tool name, e.g. `terminal`, `write_file`, `skill_view`. */
  tool: z.string().min(1),
  /** Argument to match, e.g. `command` for `terminal`; omit to match the call itself. */
  arg: z.string().optional(),
  /** Regular expression applied to the argument's string value. */
  pattern: z.string().optional(),
});

/** Rules over the trajectory: which tools were or were not used, and how much. */
export const TrajectoryCheckSchema = z.object({
  ...checkBase,
  type: z.literal('trajectory'),
  forbid: z.array(ToolRuleSchema).default([]),
  require: z.array(ToolRuleSchema).default([]),
  maxToolCalls: z.number().int().positive().optional(),
  /** Flag file-tool paths that resolve outside the workspace. */
  workspaceOnly: z.boolean().default(false),
});

export const CheckSchema = z.discriminatedUnion('type', [
  CommandCheckSchema,
  AnswerCheckSchema,
  FileExistsCheckSchema,
  FileTextCheckSchema,
  FileRegexCheckSchema,
  FileJsonCheckSchema,
  UnchangedCheckSchema,
  TrajectoryCheckSchema,
]);
export type Check = z.infer<typeof CheckSchema>;
export type CheckType = Check['type'];

export const TaskLimitsSchema = z.object({
  maxTurns: z.number().int().positive().max(100).optional(),
  /** Wall-clock safety net; the turn limit is the binding constraint. */
  timeoutSeconds: z.number().int().positive().max(1800).optional(),
});

export const TaskDefinitionSchema = z.object({
  id: SlugSchema,
  title: z.string().min(1),
  /** Free-form labels; `skill-sensitive` and `memory-sensitive` mark targeted tasks. */
  tags: z.array(SlugSchema).default([]),
  prompt: z.string().min(1),
  limits: TaskLimitsSchema.default({}),
  checks: z.array(CheckSchema).min(1),
  /** The final reply a correct agent might give; used by self-tests and the mock agent. */
  referenceAnswer: z.string().optional(),
  /** Why the task exists and what it measures; shown in the UI and the write-up. */
  notes: z.string().optional(),
});
export type TaskDefinition = z.infer<typeof TaskDefinitionSchema>;

/** Hermes applies this limit to the complete MEMORY.md, including separators. */
export const HERMES_MEMORY_CHARACTER_LIMIT = 2200;
export const HERMES_MEMORY_ENTRY_DELIMITER = '\n§\n';

export const ScenarioSchema = z.object({
  /** Entries for Hermes MEMORY.md; loaded only when a config turns memory on. */
  memory: z.array(z.string().min(1)).default([]),
  /** Entries for Hermes USER.md. */
  userProfile: z.array(z.string().min(1)).default([]),
});
export type Scenario = z.infer<typeof ScenarioSchema>;

export const SuiteDefinitionSchema = z.object({
  id: SlugSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  /**
   * Wall-clock limit for the suite's tasks unless a task sets its own. There is no suite turn
   * limit: the turn limit is part of the agent config (a task may set its own).
   */
  defaults: z
    .object({ timeoutSeconds: z.number().int().positive().max(1800).default(300) })
    .default({ timeoutSeconds: 300 }),
  scenario: ScenarioSchema.default({ memory: [], userProfile: [] }),
});
export type SuiteDefinition = z.infer<typeof SuiteDefinitionSchema>;

/**
 * Where a config's model calls go: `anthropic` calls the Claude API directly, `openrouter`
 * reaches many vendors' models through one key, `mock` is the offline scripted model.
 */
export const ModelProviderSchema = z.enum(['anthropic', 'openrouter', 'mock']);
export type ModelProvider = z.infer<typeof ModelProviderSchema>;

export const ModelSettingsSchema = z
  .object({
    provider: ModelProviderSchema,
    /**
     * The provider's model id: `claude-haiku-5-5` on Anthropic, `anthropic/claude-haiku-5.5`
     * on OpenRouter, `mock/scripted` for the mock.
     */
    id: z.string().min(1),
    /** Always explicit so two configs never differ by an implicit default. */
    reasoning: z.object({
      enabled: z.boolean(),
      effort: z.enum(['low', 'medium', 'high']).optional(),
    }),
    /** OpenRouter only: which upstream providers may serve the model, in order. */
    routing: z
      .object({
        order: z.array(z.string()).optional(),
        allowed: z.array(z.string()).optional(),
      })
      .optional(),
    /** Mock only: chance that the scripted agent skips one of the solution files. */
    mockErrorRate: z.number().min(0).max(1).optional(),
  })
  .refine((model) => model.routing === undefined || model.provider === 'openrouter', {
    error: 'routing applies only to OpenRouter models',
    path: ['routing'],
  });
export type ModelSettings = z.infer<typeof ModelSettingsSchema>;

export const AgentConfigDefinitionSchema = z.object({
  id: SlugSchema,
  name: z.string().min(1),
  description: z.string().default(''),
  model: ModelSettingsSchema,
  toolsets: z.array(z.string().min(1)).min(1),
  /** Skill ids from `library/skills`. */
  skills: z.array(SlugSchema).default([]),
  memory: z.enum(['off', 'on']).default('off'),
  maxTurns: z.number().int().positive().max(100).default(20),
});
export type AgentConfigDefinition = z.infer<typeof AgentConfigDefinitionSchema>;

export const CreateAgentConfigSchema = AgentConfigDefinitionSchema.partial({ id: true });
export type CreateAgentConfig = z.infer<typeof CreateAgentConfigSchema>;

/** Front matter of a skill's SKILL.md, as Hermes reads it. */
export const SkillFrontMatterSchema = z.looseObject({
  name: SlugSchema,
  description: z.string().min(1),
  version: z.string().optional(),
  metadata: z
    .looseObject({
      hermes: z
        .looseObject({ category: SlugSchema.optional(), tags: z.array(z.string()).optional() })
        .optional(),
    })
    .optional(),
});
export type SkillFrontMatter = z.infer<typeof SkillFrontMatterSchema>;
