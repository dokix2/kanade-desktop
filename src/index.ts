import { app, BrowserWindow, ipcMain, session } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { setupAutoUpdater } from './auto-updater.js';
import { getLocaleSetting, getPresenceConfig, store } from './config/store.js';
import { normalizeLocale, setLocale } from './i18n/index.js';
import { unloadAllMainPlugins } from './loader/main.js';
import { AppMenuController } from './main/app-menu.js';
import { createElectronPresenceSettingsService } from './main/electron-presence-settings.js';
import { installYouTubeHeaderPolicy } from './main/content-security.js';
import { createMainWindow } from './main/main-window.js';
import { registerNavigationIPC } from './main/navigation-ipc.js';
import { createMainPluginRegistry } from './main/plugin-registry.js';
import { registerSettingsIpc } from './main/settings-ipc.js';
import { SettingsWindowController } from './main/settings-window.js';
import { applyPresenceConfigChange } from './plugins/discord-presence/backend.js';
import { PlaybackMetadataService } from './lib/playback/playback-metadata-service.js';
import { ElectronNativePictureInPictureService } from './main/native-picture-in-picture-service.js';
import { PlaybackCoordinatorService } from './main/playback-coordinator-service.js';

// electron-vite's generated __dirname shim is disabled by bundled Supabase
// source comments, so keep the entry-point path explicit.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

let mainWindow: BrowserWindow | null = null;
let unregisterSettingsIpc: (() => void) | undefined;
const playbackCoordinator = new PlaybackCoordinatorService(ipcMain);

const nativePictureInPicture = new ElectronNativePictureInPictureService(
  () => playbackCoordinator.ownerWindow as BrowserWindow | null,
);

const settingsWindow = new SettingsWindowController(
  path.join(__dirname, '../preload/settings-preload.cjs'),
  process.env.ELECTRON_RENDERER_URL,
  path.join(__dirname, '../renderer/settings-window/index.html'),
);

const appMenu = new AppMenuController({
  getMainWindow: () => mainWindow,
  openSettings: (parent) => { settingsWindow.open(parent); },
  copySessionCode: () => { ipcMain.emit('plugin:session-room:copy-code'); },
  setNativePictureInPicture: async (enabled) => {
    await nativePictureInPicture.setEnabled(enabled);
  },
});
nativePictureInPicture.subscribe((state) => appMenu.setNativePictureInPictureState(state));

const presenceSettings = createElectronPresenceSettingsService(applyPresenceConfigChange);
const playbackMetadata = new PlaybackMetadataService({
  getApiBase: () => store.get('kanade').apiBase,
  getTitleLanguage: () => getPresenceConfig().titleLanguage,
});
const plugins = createMainPluginRegistry({
  onSessionActiveChange: (active) => {
    appMenu.setSessionActive(active);
  },
  mediaIntegrations: {
    getDiscordEnabled: presenceSettings.getEnabled,
    setDiscordEnabled: presenceSettings.setEnabled,
    getNativePictureInPictureState: () => nativePictureInPicture.current,
    setNativePictureInPictureEnabled: async (enabled) => {
      await nativePictureInPicture.setEnabled(enabled);
    },
  },
  playbackMetadata,
  nativePictureInPicture,
  playbackCoordinator,
});

function openMainWindow(): BrowserWindow {
  const win = createMainWindow({
    preloadPath: path.join(__dirname, '../preload/preload.cjs'),
    plugins,
    onClosed: (closed) => {
      if (mainWindow === closed) mainWindow = null;
    },
  });
  mainWindow = win;
  playbackCoordinator.registerWindow(win, { role: 'browse' });
  playbackCoordinator.activateWindow(win.webContents.id);
  return win;
}

app.whenReady().then(() => {
  installYouTubeHeaderPolicy(session.defaultSession);
  setLocale(getLocaleSetting() ?? normalizeLocale(app.getLocale()));

  openMainWindow();
  registerNavigationIPC(() => mainWindow);
  unregisterSettingsIpc = registerSettingsIpc({
    ipcMain,
    getSettingsWindow: () => settingsWindow.current,
    getAllWindows: () => BrowserWindow.getAllWindows(),
    fromWebContents: (contents) => BrowserWindow.fromWebContents(contents),
    getSystemLocale: () => app.getLocale(),
    openSettings: (parent) => { settingsWindow.open(parent); },
    reinstallMenu: () => appMenu.install(),
    applyPresenceConfig: presenceSettings.applyConfig,
  });
  appMenu.install();
  setupAutoUpdater(() => mainWindow);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  unregisterSettingsIpc?.();
  unregisterSettingsIpc = undefined;
  void unloadAllMainPlugins();
  playbackCoordinator.dispose();
});
