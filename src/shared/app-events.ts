import type { KanadeConfig } from '../config/store.js';
import type { Locale } from '../i18n/dictionaries.js';

/** Global IPC channels owned by the application shell (not by a plugin). */
export const APP_IPC = {
  navigationChanged: 'navigation:changed',
  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  settingsOpen: 'settings:open',
  localeGet: 'app:locale:get',
} as const;

/** Main-to-renderer broadcasts that multiple plugins may consume. */
export const APP_EVENTS = {
  settingsChanged: 'settings:changed',
  localeChanged: 'i18n:locale-changed',
  adminVideoDataChanged: 'admin-video:data-changed',
} as const;

export interface NavigationChangedPayload {
  url: string;
  videoId: string | null;
}

export interface AppEventPayloads {
  [APP_EVENTS.settingsChanged]: KanadeConfig;
  [APP_EVENTS.localeChanged]: Locale | null;
  [APP_EVENTS.adminVideoDataChanged]: { videoId: string };
}
