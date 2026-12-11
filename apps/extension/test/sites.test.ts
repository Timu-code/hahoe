import { describe, expect, it } from 'vitest';
import { siteOf } from '../src/lib/sites';

describe('siteOf', () => {
  it('finds the AI site of a page by its address', () => {
    expect(siteOf('https://chatgpt.com/c/123')?.id).toBe('chatgpt');
    expect(siteOf('https://claude.ai/new')?.id).toBe('claude');
    expect(siteOf('https://gemini.google.com/app')?.id).toBe('gemini');
  });

  it('does not take a look-alike address for a site', () => {
    expect(siteOf('https://chatgpt.com.example.net/')).toBeUndefined();
    expect(siteOf('http://claude.ai/new')).toBeUndefined();
    expect(siteOf('https://example.com/?https://claude.ai/')).toBeUndefined();
  });
});
