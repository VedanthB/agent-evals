/**
 * The offline scripted agent behind `mock` configs: it writes the task's reference
 * solution with Hermes's own `write_file` tool, then answers with the reference reply.
 * `mockErrorRate` makes it skip one solution file in that share of runs, chosen by a seed
 * derived from the run, so a demo experiment shows real, reproducible differences.
 */
import { createHash } from 'node:crypto';
import type { FileMap } from '@agent-evals/contracts';
import type { MockScript } from '../mock-model/mock-model-server.js';

/** A number in [0, 1) derived from the seed; the same seed always gives the same number. */
export function seededUnit(seed: string): number {
  return createHash('sha256').update(seed).digest().readUInt32BE(0) / 2 ** 32;
}

export function buildMockScript(options: {
  solution: FileMap;
  referenceAnswer: string | undefined;
  errorRate: number;
  seed: string;
}): MockScript {
  const paths = Object.keys(options.solution)
    .filter((path) => options.solution[path]?.encoding === 'utf8')
    .sort();
  let skipped: string | null = null;
  if (paths.length > 0 && seededUnit(`${options.seed}:error`) < options.errorRate) {
    skipped = paths[Math.floor(seededUnit(`${options.seed}:which`) * paths.length)] ?? null;
  }
  const steps: MockScript['steps'] = paths
    .filter((path) => path !== skipped)
    .map((path) => ({
      kind: 'tools' as const,
      calls: [
        { name: 'write_file', arguments: { path, content: options.solution[path]!.content } },
      ],
    }));
  steps.push({ kind: 'final', content: options.referenceAnswer ?? 'Done.' });
  return { steps };
}
