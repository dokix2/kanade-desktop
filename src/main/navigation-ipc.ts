import { ipcMain, type BrowserWindow } from 'electron';
import { store } from '../config/store.js';
import { isSafeYouTubeUrl } from '../lib/url-guard.js';
import { APP_IPC, type NavigationChangedPayload } from '../shared/app-events.js';

export function registerNavigationIPC(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.on(APP_IPC.navigationChanged, (event, data: NavigationChangedPayload) => {
    const win = getMainWindow();
    if (!win || win.isDestroyed()) return;
    if (event.sender !== win.webContents) return;
    if (isSafeYouTubeUrl(data.url)) {
      store.set('lastUrl', data.url);
    }
  });
}
