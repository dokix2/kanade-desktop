import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadAllMainPlugins, unloadAllMainPlugins } from './main.js';
import type { PluginDef } from '../types/plugins.js';

afterEach(async () => {
  await unloadAllMainPlugins();
  vi.restoreAllMocks();
});

describe('main plugin loader', () => {
  it('isolates a failed plugin and continues starting independent plugins', async () => {
    const started: string[] = [];
    const stopped: string[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const plugins: Record<string, PluginDef> = {
      broken: {
        name: () => 'broken',
        backend: { start: () => { throw new Error('missing optional config'); } },
      },
      healthy: {
        name: () => 'healthy',
        backend: {
          start: () => { started.push('healthy'); },
          stop: () => { stopped.push('healthy'); },
        },
      },
    };

    await loadAllMainPlugins(
      plugins,
      {} as Parameters<typeof loadAllMainPlugins>[1],
      {} as Parameters<typeof loadAllMainPlugins>[2],
    );

    expect(started).toEqual(['healthy']);
    expect(error).toHaveBeenCalledWith(
      '[kanade-loader] FAILED main plugin: broken',
      expect.objectContaining({ message: 'missing optional config' }),
    );
    await unloadAllMainPlugins();
    expect(stopped).toEqual(['healthy']);
  });

  it('removes plugin IPC registrations and stops plugins in reverse order', async () => {
    const stopped: string[] = [];
    const onListener = vi.fn();
    const handleListener = vi.fn();
    const ipc = fakeIpcMain();
    const plugins: Record<string, PluginDef> = {
      first: {
        name: () => 'first',
        backend: {
          start: (ctx) => {
            ctx.ipc.on('event', onListener);
            ctx.ipc.handle('request', handleListener);
          },
          stop: () => { stopped.push('first'); },
        },
      },
      second: {
        name: () => 'second',
        backend: {
          start: () => undefined,
          stop: () => { stopped.push('second'); },
        },
      },
    };

    await loadAllMainPlugins(plugins, fakeWindow(), ipc);
    await unloadAllMainPlugins();

    expect(stopped).toEqual(['second', 'first']);
    expect(ipc.removeListener).toHaveBeenCalledWith(
      'plugin:first:event',
      expect.any(Function),
    );
    expect(ipc.removeHandler).toHaveBeenCalledWith('plugin:first:request');
  });

  it('rolls back IPC registered by a plugin that fails during startup', async () => {
    const ipc = fakeIpcMain();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const plugins: Record<string, PluginDef> = {
      broken: {
        name: () => 'broken',
        backend: {
          start: (ctx) => {
            ctx.ipc.on('partial', () => undefined);
            throw new Error('startup failed');
          },
        },
      },
    };

    await loadAllMainPlugins(plugins, fakeWindow(), ipc);

    expect(ipc.removeListener).toHaveBeenCalledWith(
      'plugin:broken:partial',
      expect.any(Function),
    );
    expect(error).toHaveBeenCalled();
  });

  it('unloads an existing host before loading plugins for a replacement window', async () => {
    const stopped: string[] = [];
    const def: PluginDef = {
      name: () => 'singleton',
      backend: {
        start: () => undefined,
        stop: () => { stopped.push('singleton'); },
      },
    };

    await loadAllMainPlugins({ singleton: def }, fakeWindow(), fakeIpcMain());
    await loadAllMainPlugins({ singleton: def }, fakeWindow(), fakeIpcMain());

    expect(stopped).toEqual(['singleton']);
  });

  it('runs a cleanup returned by plugin startup', async () => {
    const cleanup = vi.fn();
    const def: PluginDef = {
      name: () => 'runtime-cleanup',
      backend: { start: () => cleanup },
    };

    await loadAllMainPlugins({ runtime: def }, fakeWindow(), fakeIpcMain());
    await unloadAllMainPlugins();

    expect(cleanup).toHaveBeenCalledOnce();
  });
});

function fakeWindow(): Parameters<typeof loadAllMainPlugins>[1] {
  return {
    webContents: { send: vi.fn() },
  } as unknown as Parameters<typeof loadAllMainPlugins>[1];
}

function fakeIpcMain(): Parameters<typeof loadAllMainPlugins>[2] & {
  removeListener: ReturnType<typeof vi.fn>;
  removeHandler: ReturnType<typeof vi.fn>;
} {
  return {
    on: vi.fn(),
    handle: vi.fn(),
    removeListener: vi.fn(),
    removeHandler: vi.fn(),
  } as unknown as ReturnType<typeof fakeIpcMain>;
}
