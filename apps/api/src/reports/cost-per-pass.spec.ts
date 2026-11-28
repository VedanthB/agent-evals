import { describe, expect, it } from 'vitest';
import { costPerPass } from './reports.service.js';

describe('costPerPass', () => {
  it('divides the spend of every finished run, failures included, by the passes', () => {
    expect(
      costPerPass([
        { status: 'finished', outcome: 'passed', costUsd: 0.2 },
        { status: 'finished', outcome: 'failed', costUsd: 0.2 },
        { status: 'finished', outcome: 'errored', costUsd: 0.1 },
        { status: 'finished', outcome: 'cancelled', costUsd: 0.5 },
        { status: 'running', outcome: null, costUsd: null },
      ]),
    ).toBeCloseTo(0.5, 10);
  });

  it('is unknown without a pass, or while any finished run has no price', () => {
    expect(costPerPass([{ status: 'finished', outcome: 'failed', costUsd: 0.2 }])).toBeNull();
    expect(
      costPerPass([
        { status: 'finished', outcome: 'passed', costUsd: 0.2 },
        { status: 'finished', outcome: 'failed', costUsd: null },
      ]),
    ).toBeNull();
  });
});
