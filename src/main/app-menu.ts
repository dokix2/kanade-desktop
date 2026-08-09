import { Menu, type BrowserWindow } from 'electron';

import { t } from '../i18n/index.js';
import type { NativePictureInPictureState } from '../lib/playback/native-picture-in-picture.js';

export interface AppMenuDependencies {
  getMainWindow: () => BrowserWindow | null;
  openSettings: (parent: BrowserWindow) => void;
  copySessionCode: () => void;
  setNativePictureInPicture: (enabled: boolean) => void | Promise<void>;
  platform?: NodeJS.Platform;
}

export class AppMenuController {
  private sessionActive = false;
  private nativePipState: NativePictureInPictureState = {
    active: false,
    available: false,
    youtubeMiniplayer: false,
    reason: 'no-active-video',
  };
  private readonly platform: NodeJS.Platform;

  constructor(private readonly dependencies: AppMenuDependencies) {
    this.platform = dependencies.platform ?? process.platform;
  }

  install(): void {
    Menu.setApplicationMenu(Menu.buildFromTemplate(this.template()));
  }

  setSessionActive(active: boolean): void {
    this.sessionActive = active;
    const menu = Menu.getApplicationMenu();
    if (!menu) return;
    for (const id of ['session-copy-code', 'session-show', 'session-leave', 'session-add-current'] as const) {
      const item = menu.getMenuItemById(id);
      if (item) item.enabled = active;
    }
    for (const id of ['session-create', 'session-join'] as const) {
      const item = menu.getMenuItemById(id);
      if (item) item.enabled = !active;
    }
  }

  setNativePictureInPictureState(state: NativePictureInPictureState): void {
    this.nativePipState = state;
    const item = Menu.getApplicationMenu()?.getMenuItemById('video-native-pip');
    if (!item) return;
    item.enabled = state.active || state.available;
    item.label = state.active ? t('nativePip.exit') : t('nativePip.enter');
  }

  private accelerator(mac: string, other: string): string {
    return this.platform === 'darwin' ? mac : other;
  }

  private send(event: string): void {
    this.dependencies.getMainWindow()?.webContents.send(`plugin:session-room:${event}`);
  }

  private template(): Electron.MenuItemConstructorOptions[] {
    return [
      {
        label: 'YouTube',
        submenu: [
          {
            label: 'Go to URL or Video ID...',
            accelerator: this.accelerator('Cmd+L', 'Ctrl+L'),
            click: () => {
              this.dependencies.getMainWindow()?.webContents.send('plugin:url-prompt:show');
            },
          },
          { type: 'separator' },
          {
            label: 'Settings...',
            accelerator: this.accelerator('Cmd+,', 'Ctrl+,'),
            click: () => {
              const main = this.dependencies.getMainWindow();
              if (main) this.dependencies.openSettings(main);
            },
          },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      {
        label: t('nativePip.menuTitle'),
        submenu: [
          {
            id: 'video-native-pip',
            label: this.nativePipState.active ? t('nativePip.exit') : t('nativePip.enter'),
            enabled: this.nativePipState.active || this.nativePipState.available,
            accelerator: this.accelerator('Alt+Cmd+P', 'Alt+Ctrl+P'),
            click: () => {
              void Promise.resolve(
                this.dependencies.setNativePictureInPicture(!this.nativePipState.active),
              ).catch((error) => console.warn('[native-picture-in-picture] menu command failed', error));
            },
          },
        ],
      },
      {
        label: t('session.menuTitle'),
        submenu: [
          {
            id: 'session-create',
            label: t('session.start'),
            enabled: !this.sessionActive,
            accelerator: this.accelerator('Cmd+Shift+S', 'Ctrl+Shift+S'),
            click: () => this.send('open-create-dialog'),
          },
          {
            id: 'session-join',
            label: t('session.join'),
            enabled: !this.sessionActive,
            accelerator: this.accelerator('Cmd+Shift+J', 'Ctrl+Shift+J'),
            click: () => this.send('open-join-dialog'),
          },
          { type: 'separator' },
          {
            id: 'session-copy-code',
            label: t('session.copyCode'),
            enabled: this.sessionActive,
            click: () => this.dependencies.copySessionCode(),
          },
          {
            id: 'session-show',
            label: t('session.showSession'),
            enabled: this.sessionActive,
            click: () => this.send('show-session-window'),
          },
          {
            id: 'session-add-current',
            label: t('session.addCurrent'),
            enabled: this.sessionActive,
            accelerator: this.accelerator('Cmd+Shift+A', 'Ctrl+Shift+A'),
            click: () => this.send('add-current-video'),
          },
          {
            id: 'session-leave',
            label: t('session.leave'),
            enabled: this.sessionActive,
            accelerator: this.accelerator('Cmd+Shift+L', 'Ctrl+Shift+L'),
            click: () => this.send('leave'),
          },
        ],
      },
      {
        label: 'History',
        submenu: [
          {
            label: 'Back',
            accelerator: this.accelerator('Cmd+[', 'Alt+Left'),
            click: () => {
              const history = this.dependencies.getMainWindow()?.webContents.navigationHistory;
              if (history?.canGoBack()) history.goBack();
            },
          },
          {
            label: 'Forward',
            accelerator: this.accelerator('Cmd+]', 'Alt+Right'),
            click: () => {
              const history = this.dependencies.getMainWindow()?.webContents.navigationHistory;
              if (history?.canGoForward()) history.goForward();
            },
          },
        ],
      },
    ];
  }
}
