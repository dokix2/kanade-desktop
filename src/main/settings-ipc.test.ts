import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-store', () => ({
  default: class FakeStore {
    constructor(_options: unknown) {}
    get(): Record<string, unknown> { return {}; }
    set(): void {}
  },
}));

const { assertSettingsSender } = await import('./settings-ipc.js');

describe('settings IPC sender boundary', () => {
  it('accepts only the current settings window webContents', () => {
    const sender = {};
    const settingsWindow = {
      isDestroyed: () => false,
      webContents: sender,
    };

    expect(() => assertSettingsSender(
      sender as Parameters<typeof assertSettingsSender>[0],
      settingsWindow as Parameters<typeof assertSettingsSender>[1],
    )).not.toThrow();
    expect(() => assertSettingsSender(
      {} as Parameters<typeof assertSettingsSender>[0],
      settingsWindow as Parameters<typeof assertSettingsSender>[1],
    )).toThrow(/settings window/i);
  });

  it('rejects missing and destroyed settings windows', () => {
    const sender = {} as Parameters<typeof assertSettingsSender>[0];
    expect(() => assertSettingsSender(sender, null)).toThrow(/settings window/i);
    expect(() => assertSettingsSender(sender, {
      isDestroyed: () => true,
      webContents: sender,
    } as Parameters<typeof assertSettingsSender>[1])).toThrow(/settings window/i);
  });
});
