import type {
  BrowserWindow,
  IpcMain,
  IpcMainEvent,
  IpcMainInvokeEvent,
  WebContents,
} from 'electron';

import { getLocaleSetting, getPresenceConfig, store } from '../config/store.js';
import { parseSettingsInput } from '../config/settings-validation.js';
import { normalizeLocale, setLocale } from '../i18n/index.js';
import type { PresenceConfig } from '../config/store.js';
import { APP_EVENTS, APP_IPC } from '../shared/app-events.js';

export interface SettingsIpcDependencies {
  ipcMain: IpcMain;
  getSettingsWindow: () => BrowserWindow | null;
  getAllWindows: () => BrowserWindow[];
  fromWebContents: (contents: WebContents) => BrowserWindow | null;
  getSystemLocale: () => string;
  openSettings: (parent: BrowserWindow) => void;
  reinstallMenu: () => void;
  applyPresenceConfig: (config: PresenceConfig) => void;
}

export function registerSettingsIpc(deps: SettingsIpcDependencies): () => void {
  const getSettings = (event: IpcMainInvokeEvent) => {
    assertSettingsSender(event.sender, deps.getSettingsWindow());
    const config = store.get('kanade');
    return {
      adminApiKey: config.adminApiKey,
      apiBase: config.apiBase,
      presence: getPresenceConfig(),
      locale: config.locale ?? null,
      session: config.session ?? { displayName: '' },
    };
  };
  const saveSettings = (event: IpcMainInvokeEvent, input: unknown) => {
    assertSettingsSender(event.sender, deps.getSettingsWindow());
    const settings = parseSettingsInput(input);
    store.set('kanade', settings);
    setLocale(settings.locale ?? normalizeLocale(deps.getSystemLocale()));
    deps.reinstallMenu();
    for (const window of deps.getAllWindows()) {
      window.webContents.send(APP_EVENTS.settingsChanged, settings);
      window.webContents.send(APP_EVENTS.localeChanged, settings.locale);
    }
    deps.applyPresenceConfig(settings.presence);
    return { ok: true };
  };
  const getAppLocale = () => getLocaleSetting();
  const openSettings = (event: IpcMainEvent) => {
    const sender = deps.fromWebContents(event.sender);
    if (sender) deps.openSettings(sender);
  };

  deps.ipcMain.handle(APP_IPC.settingsGet, getSettings);
  deps.ipcMain.handle(APP_IPC.settingsSave, saveSettings);
  deps.ipcMain.handle(APP_IPC.localeGet, getAppLocale);
  deps.ipcMain.on(APP_IPC.settingsOpen, openSettings);

  return () => {
    deps.ipcMain.removeHandler(APP_IPC.settingsGet);
    deps.ipcMain.removeHandler(APP_IPC.settingsSave);
    deps.ipcMain.removeHandler(APP_IPC.localeGet);
    deps.ipcMain.removeListener(APP_IPC.settingsOpen, openSettings);
  };
}

export function assertSettingsSender(
  sender: WebContents,
  settingsWindow: BrowserWindow | null,
): void {
  if (
    !settingsWindow
    || settingsWindow.isDestroyed()
    || sender !== settingsWindow.webContents
  ) throw new Error('Settings IPC is only available to the settings window.');
}
