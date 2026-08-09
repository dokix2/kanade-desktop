import { describe, expect, it, vi } from 'vitest';

import { NATIVE_PIP_BRIDGE_KEY, PRELOAD_ISOLATED_WORLD_ID } from '../shared/native-pip-bridge.js';
import { ElectronNativePictureInPictureService } from './native-picture-in-picture-service.js';

describe('ElectronNativePictureInPictureService', () => {
  it('executes the isolated preload bridge with a synthetic user gesture', async () => {
    const next = state({ active: true, available: true, reason: null });
    const execute = vi.fn(async () => next);
    const service = new ElectronNativePictureInPictureService(() => fakeWindow(execute));

    await expect(service.setEnabled(true)).resolves.toEqual(next);

    expect(execute).toHaveBeenCalledWith(
      PRELOAD_ISOLATED_WORLD_ID,
      [{ code: `globalThis[${JSON.stringify(NATIVE_PIP_BRIDGE_KEY)}]?.setEnabled(true)` }],
      true,
    );
    expect(service.current).toEqual(next);
  });

  it('publishes renderer state only when it changes', () => {
    const service = new ElectronNativePictureInPictureService(() => null);
    const listener = vi.fn();
    const unsubscribe = service.subscribe(listener);
    const next = state({ available: true, reason: null });

    service.updateState(next);
    service.updateState({ ...next });
    unsubscribe();
    service.updateState(state());

    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenNthCalledWith(1, service.initial);
    expect(listener).toHaveBeenNthCalledWith(2, next);
  });

  it('fails clearly when the main window or preload bridge is unavailable', async () => {
    const missingWindow = new ElectronNativePictureInPictureService(() => null);
    await expect(missingWindow.setEnabled(true)).rejects.toThrow('main window is unavailable');

    const missingBridge = new ElectronNativePictureInPictureService(
      () => fakeWindow(vi.fn(async () => undefined)),
    );
    await expect(missingBridge.setEnabled(true)).rejects.toThrow('preload bridge is unavailable');
  });
});

function state(overrides: Record<string, unknown> = {}) {
  return {
    active: false,
    available: false,
    youtubeMiniplayer: false,
    reason: 'no-active-video' as const,
    ...overrides,
  };
}

function fakeWindow(execute: ReturnType<typeof vi.fn>) {
  return {
    isDestroyed: () => false,
    webContents: { executeJavaScriptInIsolatedWorld: execute },
  } as unknown as Electron.BrowserWindow;
}
