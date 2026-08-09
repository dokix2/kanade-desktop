import { BrowserWindow } from 'electron';

import { getPresenceConfig, store, type PresenceConfig } from '../config/store.js';
import { APP_EVENTS } from '../shared/app-events.js';
import {
  createPresenceSettingsService,
  type PresenceSettingsService,
} from './presence-settings-service.js';

/** Electron adapter for the pure presence-settings service. */
export function createElectronPresenceSettingsService(
  applyRuntime: (config: PresenceConfig) => void,
): PresenceSettingsService {
  return createPresenceSettingsService({
    readSettings: () => store.get('kanade'),
    readPresence: getPresenceConfig,
    writeSettings: (settings) => store.set('kanade', settings),
    applyRuntime,
    broadcast: (settings) => {
      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.send(APP_EVENTS.settingsChanged, settings);
      }
    },
  });
}
