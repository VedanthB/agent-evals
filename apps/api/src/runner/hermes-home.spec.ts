import { describe, expect, it } from 'vitest';
import { hermesConfig } from './hermes-home.js';

describe('hermesConfig', () => {
  it('turns off OpenRouter’s response cache, which would replay one trial’s reply into the next', () => {
    expect(hermesConfig(false)).toMatchObject({ openrouter: { response_cache: false } });
  });

  it('pins the five-minute prompt cache the Anthropic prices assume', () => {
    expect(hermesConfig(false)).toMatchObject({ prompt_caching: { cache_ttl: '5m' } });
  });

  it('switches memory and the user profile together', () => {
    expect(hermesConfig(true)).toMatchObject({
      memory: { memory_enabled: true, user_profile_enabled: true },
    });
    expect(hermesConfig(false)).toMatchObject({
      memory: { memory_enabled: false, user_profile_enabled: false },
    });
  });
});
