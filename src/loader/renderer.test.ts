import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PluginDef } from '../types/plugins.js';

const electron = vi.hoisted(() => ({
  ipcRenderer: {
    send: vi.fn(),
    invoke: vi.fn(),
    on: vi.fn(),
    removeListener: vi.fn(),
  },
}));

vi.mock('electron', () => electron);

const { loadAllRendererPlugins, unloadAllRendererPlugins } = await import('./renderer.js');

afterEach(async () => {
  await unloadAllRendererPlugins();
  vi.restoreAllMocks();
  for (const method of Object.values(electron.ipcRenderer)) method.mockClear();
});

describe('renderer plugin loader', () => {
  it('disposes scoped IPC and stops successfully loaded plugins in reverse order', async () => {
    const stopped: string[] = [];
    const plugins: Record<string, PluginDef> = {
      first: {
        name: () => 'first',
        renderer: {
          start: (ctx) => { ctx.ipc.on('state', () => undefined); },
          stop: () => { stopped.push('first'); },
        },
      },
      second: {
        name: () => 'second',
        renderer: {
          start: () => undefined,
          stop: () => { stopped.push('second'); },
        },
      },
    };

    await loadAllRendererPlugins(plugins);
    await unloadAllRendererPlugins();

    expect(stopped).toEqual(['second', 'first']);
    expect(electron.ipcRenderer.removeListener).toHaveBeenCalledWith(
      'plugin:first:state',
      expect.any(Function),
    );
  });

  it('does not retain a plugin that fails during startup', async () => {
    const stopped = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await loadAllRendererPlugins({
      broken: {
        name: () => 'broken',
        renderer: {
          start: (ctx) => {
            ctx.ipc.on('partial', () => undefined);
            throw new Error('broken');
          },
          stop: stopped,
        },
      },
    });
    await unloadAllRendererPlugins();

    expect(stopped).not.toHaveBeenCalled();
    expect(electron.ipcRenderer.removeListener).toHaveBeenCalledWith(
      'plugin:broken:partial',
      expect.any(Function),
    );
  });
});
