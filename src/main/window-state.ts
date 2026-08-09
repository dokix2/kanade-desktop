import type { BrowserWindow } from 'electron';

import { store } from '../config/store.js';

export function restoreWindowState(win: BrowserWindow): void {
  if (store.get('windowState').isMaximized) win.maximize();
}

export function installWindowStatePersistence(win: BrowserWindow): void {
  const save = (): void => saveWindowState(win);
  win.on('resize', save);
  win.on('move', save);
  win.on('maximize', () => store.set('windowState.isMaximized', true));
  win.on('unmaximize', () => store.set('windowState.isMaximized', false));
}

function saveWindowState(win: BrowserWindow): void {
  if (win.isMaximized()) {
    store.set('windowState.isMaximized', true);
    return;
  }
  const bounds = win.getBounds();
  store.set('windowState', {
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    isMaximized: false,
  });
}
