import { contextBridge, ipcRenderer } from 'electron';
import type { PresenceConfig, Locale } from '../config/store.js';
import { setLocale, detectLocale } from '../i18n/index.js';
import { APP_EVENTS, APP_IPC } from '../shared/app-events.js';

// Initial sync — settings window 의 i18n 도 사용자 선택 locale 반영
ipcRenderer.invoke(APP_IPC.settingsGet).then((settings) => {
  if (settings?.locale) setLocale(settings.locale);
}).catch((e) => {
  console.warn('[kanade-settings] i18n init failed:', e);
});

// Live update — 사용자가 locale 바꾸면 자기 창도 즉시 반응
ipcRenderer.on(APP_EVENTS.localeChanged, (_e, newLocale: Locale | null) => {
  setLocale(newLocale ?? detectLocale());
});

contextBridge.exposeInMainWorld('kanadeSettings', {
  get: () => ipcRenderer.invoke(APP_IPC.settingsGet),
  save: (v: {
    adminApiKey: string;
    apiBase: string;
    presence: PresenceConfig;
    locale: Locale | null;
    session: { displayName: string };
  }) => ipcRenderer.invoke(APP_IPC.settingsSave, v),
  onLocaleChanged: (callback: (locale: Locale | null) => void) => {
    ipcRenderer.on(APP_EVENTS.localeChanged, (_e, locale: Locale | null) => callback(locale));
  },
});
