import { describe, expect, it } from 'vitest';
import { ModelSettingsSchema } from './definitions.js';

describe('ModelSettingsSchema', () => {
  const routing = { order: ['anthropic'], allowed: ['anthropic'] };

  it('accepts the three providers', () => {
    for (const [provider, id] of [
      ['anthropic', 'claude-haiku-5-5'],
      ['openrouter', 'anthropic/claude-haiku-5.5'],
      ['mock', 'mock/scripted'],
    ])
      expect(
        ModelSettingsSchema.safeParse({ provider, id, reasoning: { enabled: false } }).success,
      ).toBe(true);
  });

  it('keeps upstream routing for OpenRouter models', () => {
    const parsed = ModelSettingsSchema.parse({
      provider: 'openrouter',
      id: 'anthropic/claude-haiku-5.5',
      reasoning: { enabled: false },
      routing,
    });
    expect(parsed.routing).toEqual(routing);
  });

  it('refuses routing on any other provider, where it would be silently ignored', () => {
    const result = ModelSettingsSchema.safeParse({
      provider: 'anthropic',
      id: 'claude-haiku-5-5',
      reasoning: { enabled: false },
      routing,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['routing']);
  });
});
