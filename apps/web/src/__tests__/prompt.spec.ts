import { describe, expect, it } from 'vitest';
import { renderPrompt } from '@/lib/prompt';

describe('prompt display', () => {
  it('formats instructions, nested lists, file names and code fences', () => {
    const result = renderPrompt(
      'Write results.csv.\n\n1. Follow these rules.\n   - Keep each ID.\n\n```text\n<out>\n```',
    );
    expect(result).toContain('<ol>');
    expect(result).toContain('<ul>');
    expect(result).toContain('<code>results.csv</code>');
    expect(result).toContain('&lt;out&gt;');
  });

  it('renders untrusted prompt markup without scripts, links or requests for images', () => {
    const result = renderPrompt(
      '<img src="https://example.test/leak">\n\n<img onerror=alert(1)>\n\n' +
        '![remote](https://example.test/leak) [link](https://example.test) <https://example.test>',
    );
    expect(result).toContain('&lt;img');
    expect(result).not.toMatch(/<(?:a|img|script)\b/);
  });
});
