import type { RunSpec } from '@agent-evals/contracts';
import {
  startRunner,
  type RunnerHandle,
  type RunnerProcessOptions,
} from '../runner/hermes-runner.js';

/**
 * Starts one agent attempt. The worker only knows this port: production uses the Hermes
 * runner process, and tests substitute a fake that emits scripted events.
 */
export interface AgentRunner {
  start(spec: RunSpec, options: RunnerProcessOptions): RunnerHandle;
}

export const AGENT_RUNNER = Symbol('AGENT_RUNNER');

export const hermesAgentRunner: AgentRunner = { start: startRunner };
