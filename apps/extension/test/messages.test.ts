import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendMessage = vi.hoisted(() => vi.fn());
vi.mock('wxt/browser', () => ({ browser: { runtime: { sendMessage } } }));

import { ask } from '../src/lib/messages';

describe('ask', () => {
  beforeEach(() => sendMessage.mockReset());

  it('gives the answer', async () => {
    sendMessage.mockResolvedValue({ entries: [] });
    await expect(ask({ type: 'standIns' })).resolves.toEqual({ entries: [] });
  });

  it('fails when the background script answers with an error, or not at all as one from before an update', async () => {
    sendMessage.mockResolvedValue({ error: 'broken' });
    await expect(ask({ type: 'standIns' })).rejects.toThrow('broken');
    sendMessage.mockResolvedValue(undefined);
    await expect(ask({ type: 'standIns' })).rejects.toThrow('does not know "standIns"');
  });
});
