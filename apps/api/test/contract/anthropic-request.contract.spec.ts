/**
 * Contract test: what the pinned Hermes would send Anthropic for every sample config that uses
 * the Claude API, and whether the settings the platform pins in each run's Hermes home take
 * effect inside Hermes. Offline: Hermes builds the requests but nothing is sent, so it costs
 * nothing. It runs only where Hermes is installed (the app image sets HERMES_PYTHON), and
 * fails before any spend if a Hermes upgrade changes how "reasoning off" or caching is sent.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadCatalog } from '../../src/catalog/catalog-loader.js';
import { writeHermesHome } from '../../src/runner/hermes-home.js';

const pythonPath = process.env.HERMES_PYTHON ?? '';
const hermesAvailable = pythonPath !== '' && existsSync(pythonPath);
const CATALOG_DIR = path.resolve(import.meta.dirname, '../../../..');

/** Builds one request per model with Hermes's own adapter, then constructs an agent. */
const PROBE = String.raw`
import json, os, sys
sys.path.insert(0, os.environ.get("HERMES_SOURCE_DIR", "/opt/hermes"))
import hermes_bootstrap  # noqa: F401
from agent.anthropic_adapter import build_anthropic_kwargs
from agent.auxiliary_client import build_or_headers
from run_agent import AIAgent

models = json.loads(sys.argv[1])
tools = [{"type": "function", "function": {"name": "read_file", "description": "Read a file.",
          "parameters": {"type": "object", "properties": {"path": {"type": "string"}}}}}]
messages = [{"role": "system", "content": "You are an agent."}, {"role": "user", "content": "Read a.txt."}]
requests = {}
for model in models:
    kwargs = build_anthropic_kwargs(model["id"], messages, tools, None, model["reasoning"])
    requests[model["id"]] = {key: kwargs.get(key) for key in
                             ("thinking", "temperature", "top_p", "top_k", "tool_choice")}
agent = AIAgent(model=models[0]["id"], provider="anthropic", base_url="https://api.anthropic.com",
                api_key="sk-ant-contract-test-not-a-key", quiet_mode=True, platform="batch",
                enabled_toolsets=["file"], skip_memory=True, skip_context_files=True, max_iterations=1)
print(json.dumps({
    "requests": requests,
    "agent": {"apiMode": agent.api_mode, "provider": agent.provider,
              "promptCaching": bool(agent._use_prompt_caching), "cacheTtl": agent._cache_ttl},
    "openRouterHeaders": build_or_headers(),
}))
`;

interface ProbeResult {
  requests: Record<string, Record<string, unknown>>;
  agent: { apiMode: string; provider: string; promptCaching: boolean; cacheTtl: string | null };
  openRouterHeaders: Record<string, string>;
}

describe.skipIf(!hermesAvailable)('Anthropic requests from the pinned Hermes (offline)', () => {
  let home: string;
  let probe: ProbeResult;
  let models: { id: string; reasoning: { enabled: boolean } }[];

  beforeAll(async () => {
    const catalog = await loadCatalog(CATALOG_DIR);
    models = [
      ...new Map(
        catalog.configs
          .map((config) => config.definition.model)
          .filter((model) => model.provider === 'anthropic')
          .map((model) => [model.id, { id: model.id, reasoning: model.reasoning }]),
      ).values(),
    ];
    home = await mkdtemp(path.join(tmpdir(), 'anthropic-contract-'));
    await writeHermesHome(home, {
      memoryEnabled: false,
      memory: { agent: [], user: [] },
      skills: [],
    });
    const result = spawnSync(pythonPath, ['-I', '-c', PROBE, JSON.stringify(models)], {
      env: { ...process.env, HERMES_HOME: home },
      encoding: 'utf8',
      timeout: 120_000,
    });
    if (result.status !== 0) throw new Error(`probe failed: ${result.stderr}`);
    const lastLine = result.stdout.trim().split('\n').at(-1) ?? '';
    probe = JSON.parse(lastLine) as ProbeResult;
  }, 150_000);

  afterAll(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it('covers the sample Claude configs, all with reasoning off', () => {
    expect(models.map((model) => model.id).sort()).toEqual([
      'claude-haiku-5-5',
      'claude-sonnet-5-5',
    ]);
    expect(models.every((model) => !model.reasoning.enabled)).toBe(true);
  });

  it('turns thinking off the way each model accepts', () => {
    // Haiku 5.5 takes `disabled`; Sonnet 5.5 answers `disabled` with a 400 and takes `between_tools`.
    expect(probe.requests['claude-haiku-5-5']?.thinking).toEqual({ type: 'disabled' });
    expect(probe.requests['claude-sonnet-5-5']?.thinking).toEqual({ type: 'between_tools' });
  });

  it('sends no sampling settings, which the 5.5 models reject, and lets the model choose tools', () => {
    for (const request of Object.values(probe.requests)) {
      expect(request).toMatchObject({ temperature: null, top_p: null, top_k: null });
      expect(request.tool_choice).toEqual({ type: 'auto' });
    }
  });

  it('uses the native Messages API with the five-minute prompt cache the prices assume', () => {
    expect(probe.agent).toEqual({
      apiMode: 'anthropic_messages',
      provider: 'anthropic',
      promptCaching: true,
      cacheTtl: '5m',
    });
  });

  it('keeps OpenRouter’s response cache off, so trials stay independent', () => {
    expect(probe.openRouterHeaders).not.toHaveProperty('X-OpenRouter-Cache');
  });
});
