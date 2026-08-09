import { describe, expect, it, vi } from 'vitest';

import { executeRendererMediaCommand } from './renderer.js';

describe('executeRendererMediaCommand', () => {
  it('reports success only after the player command is applied', async () => {
    const apply = vi.fn(async () => true);
    await expect(executeRendererMediaCommand({
      commandId: 'command-1',
      command: { command: 'toggle-playback' },
    }, apply)).resolves.toEqual({ commandId: 'command-1', ok: true });
    expect(apply).toHaveBeenCalledWith({ command: 'toggle-playback' });
  });

  it('returns a correlated failure when the active player cannot apply the command', async () => {
    const apply = vi.fn(async () => false);
    await expect(executeRendererMediaCommand({
      commandId: 'command-2',
      command: { command: 'next' },
    }, apply)).resolves.toEqual({
      commandId: 'command-2',
      ok: false,
      error: 'Media command "next" could not be applied.',
    });
  });
});
