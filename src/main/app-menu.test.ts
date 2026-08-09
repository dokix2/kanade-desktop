import { beforeEach, describe, expect, it, vi } from 'vitest';

const electron = vi.hoisted(() => {
  type Item = {
    enabled: boolean;
    label?: string;
    accelerator?: Electron.Accelerator;
    click?: Electron.MenuItemConstructorOptions['click'];
  };
  let current: { getMenuItemById: (id: string) => Item | null } | null = null;
  const buildFromTemplate = vi.fn((template: Electron.MenuItemConstructorOptions[]) => {
    const items = new Map<string, Item>();
    for (const top of template) {
      if (!Array.isArray(top.submenu)) continue;
      for (const item of top.submenu) {
        if ('id' in item && item.id) items.set(item.id, {
          enabled: item.enabled ?? true,
          label: item.label,
          accelerator: item.accelerator,
          click: item.click,
        });
      }
    }
    return {
      template,
      getMenuItemById: (id: string) => items.get(id) ?? null,
    };
  });
  return {
    Menu: {
      buildFromTemplate,
      setApplicationMenu: vi.fn((menu) => { current = menu; }),
      getApplicationMenu: vi.fn(() => current),
    },
  };
});

vi.mock('electron', () => electron);

const { AppMenuController } = await import('./app-menu.js');

describe('AppMenuController', () => {
  beforeEach(() => vi.clearAllMocks());

  it('keeps session command availability in sync across menu rebuilds', () => {
    const controller = new AppMenuController({
      getMainWindow: () => null,
      openSettings: vi.fn(),
      copySessionCode: vi.fn(),
      setNativePictureInPicture: vi.fn(async () => undefined),
      platform: 'darwin',
    });
    controller.install();

    controller.setSessionActive(true);
    expect(electron.Menu.getApplicationMenu()?.getMenuItemById('session-create')?.enabled).toBe(false);
    expect(electron.Menu.getApplicationMenu()?.getMenuItemById('session-leave')?.enabled).toBe(true);

    controller.install();
    expect(electron.Menu.getApplicationMenu()?.getMenuItemById('session-create')?.enabled).toBe(false);
    expect(electron.Menu.getApplicationMenu()?.getMenuItemById('session-leave')?.enabled).toBe(true);
  });

  it('keeps the native PiP menu label, availability, shortcut, and command state in sync', () => {
    const setNativePictureInPicture = vi.fn(async () => undefined);
    const controller = new AppMenuController({
      getMainWindow: () => null,
      openSettings: vi.fn(),
      copySessionCode: vi.fn(),
      setNativePictureInPicture,
      platform: 'darwin',
    });
    controller.install();

    const initial = electron.Menu.getApplicationMenu()?.getMenuItemById('video-native-pip');
    expect(initial).toMatchObject({
      enabled: false,
      label: 'Enter macOS Picture in Picture',
      accelerator: 'Alt+Cmd+P',
    });

    controller.setNativePictureInPictureState({
      active: false,
      available: true,
      youtubeMiniplayer: false,
      reason: null,
    });
    const enter = electron.Menu.getApplicationMenu()?.getMenuItemById('video-native-pip');
    expect(enter).toMatchObject({ enabled: true, label: 'Enter macOS Picture in Picture' });
    enter?.click?.({} as Electron.MenuItem, {} as Electron.BrowserWindow, {} as Electron.KeyboardEvent);
    expect(setNativePictureInPicture).toHaveBeenCalledWith(true);

    controller.setNativePictureInPictureState({
      active: true,
      available: true,
      youtubeMiniplayer: true,
      reason: null,
    });
    const exit = electron.Menu.getApplicationMenu()?.getMenuItemById('video-native-pip');
    expect(exit).toMatchObject({ enabled: true, label: 'Exit macOS Picture in Picture' });
    exit?.click?.({} as Electron.MenuItem, {} as Electron.BrowserWindow, {} as Electron.KeyboardEvent);
    expect(setNativePictureInPicture).toHaveBeenLastCalledWith(false);
  });
});
