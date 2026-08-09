import { BrowserWindow, ipcMain, shell } from 'electron';

import { store } from '../config/store.js';
import { isSafeYouTubeUrl } from '../lib/url-guard.js';
import { loadAllMainPlugins, unloadAllMainPlugins } from '../loader/main.js';
import type { PluginDef } from '../types/plugins.js';
import { installWindowStatePersistence, restoreWindowState } from './window-state.js';

export interface MainWindowOptions {
  preloadPath: string;
  plugins: Record<string, PluginDef>;
  onClosed?: (window: BrowserWindow) => void;
}

export function createMainWindow(options: MainWindowOptions): BrowserWindow {
  const windowState = store.get('windowState');
  const win = new BrowserWindow({
    width: windowState.width,
    height: windowState.height,
    x: windowState.x,
    y: windowState.y,
    minWidth: 325,
    minHeight: 425,
    backgroundColor: '#000',
    show: false,
    webPreferences: {
      contextIsolation: true,
      preload: options.preloadPath,
      sandbox: false,
    },
  });

  restoreWindowState(win);
  installWindowStatePersistence(win);
  installExternalLinkPolicy(win);
  installHistoryNavigation(win);

  win.once('ready-to-show', () => win.show());
  win.once('closed', () => {
    options.onClosed?.(win);
    void unloadAllMainPlugins();
  });

  const startUrl = store.get('startUrl') || 'https://www.youtube.com';
  const lastUrl = store.get('lastUrl');
  const bootUrl = isSafeYouTubeUrl(lastUrl) ? lastUrl : startUrl;
  void win.loadURL(bootUrl);
  void loadAllMainPlugins(options.plugins, win, ipcMain);

  return win;
}

function installExternalLinkPolicy(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

function installHistoryNavigation(win: BrowserWindow): void {
  win.on('swipe' as any, (_event: Electron.Event, direction: string) => {
    const history = win.webContents.navigationHistory;
    if (direction === 'left' && history.canGoBack()) history.goBack();
    else if (direction === 'right' && history.canGoForward()) history.goForward();
  });
  win.webContents.on('app-command' as any, (_event: Electron.Event, command: string) => {
    const history = win.webContents.navigationHistory;
    if (command === 'browser-backward' && history.canGoBack()) history.goBack();
    else if (command === 'browser-forward' && history.canGoForward()) history.goForward();
  });
}
