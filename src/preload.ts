import { contextBridge, ipcRenderer, webFrame } from 'electron';
import { loadAllRendererPlugins, unloadAllRendererPlugins } from './loader/renderer.js';
import { relationOverlay } from './plugins/relation-overlay/index.js';
import { adminVideo } from './plugins/admin-video/index.js';
import { adminChannel } from './plugins/admin-channel/index.js';
import { discordPresence } from './plugins/discord-presence/index.js';
import { urlPrompt } from './plugins/url-prompt/index.js';
import { sessionRoom } from './plugins/session-room/index.js';
import { mediaControlApi } from './plugins/media-control-api/index.js';
import { systemMediaSession } from './plugins/system-media-session/index.js';
import { nativePictureInPicture } from './plugins/native-picture-in-picture/index.js';
import { setLocale, detectLocale, getLocale, type Locale } from './i18n/index.js';
import { getPageVideoId } from './lib/youtube-dom/video-id.js';
import { APP_EVENTS, APP_IPC } from './shared/app-events.js';
import { MAIN_WORLD_PLAYBACK_IDENTITY_BRIDGE_SOURCE } from './lib/playback/playback-identity-bridge.js';
import {
  setupPlaybackRendererBridge,
  type PlaybackIpcRendererLike,
} from './lib/playback/playback-renderer-bridge.js';


const kanadeMode = (process.argv.find((a) => a.startsWith('--kanade-mode=')) ?? '').split('=')[1] || 'browse';
const kanadeRoom = (process.argv.find((a) => a.startsWith('--kanade-room=')) ?? '').split('=')[1] || '';
contextBridge.exposeInMainWorld('kanadeMode', kanadeMode);
contextBridge.exposeInMainWorld('kanadeRoom', kanadeRoom);
// contextBridge only exposes to the main world. Plugin renderers run in the
// isolated (preload) world, so also stash on the isolated globalThis.
(globalThis as Record<string, unknown>).kanadeMode = kanadeMode;
(globalThis as Record<string, unknown>).kanadeRoom = kanadeRoom;

void webFrame.executeJavaScript(MAIN_WORLD_PLAYBACK_IDENTITY_BRIDGE_SOURCE).catch((error) => {
  console.warn('[kanade] playback identity bridge failed:', error);
});

function onNavigate(): void {
  const videoId = getPageVideoId();
  console.log('[kanade] navigated:', window.location.href, 'videoId:', videoId);
  ipcRenderer.send(APP_IPC.navigationChanged, {
    url: window.location.href,
    videoId,
  });
}

document.addEventListener('yt-navigate-finish', onNavigate);
window.addEventListener('load', onNavigate);
window.addEventListener('popstate', onNavigate);

// Load renderer plugins
const plugins = {
  'relation-overlay': relationOverlay,
  'admin-video': adminVideo,
  'admin-channel': adminChannel,
  'discord-presence': discordPresence,
  'url-prompt': urlPrompt,
  'session-room': sessionRoom,
  'media-control-api': mediaControlApi,
  'system-media-session': systemMediaSession,
  'native-picture-in-picture': nativePictureInPicture,
};

async function initLocale(): Promise<void> {
  try {
    const locale = await ipcRenderer.invoke(APP_IPC.localeGet);
    if (locale) setLocale(locale);
  } catch (e) {
    console.warn('[kanade] i18n init failed:', e);
  }
}

ipcRenderer.on(APP_EVENTS.localeChanged, (_e, newLocale: Locale | null) => {
  setLocale(newLocale ?? detectLocale());
});

let disposePlaybackBridge: (() => void) | undefined;
void initLocale().then(async () => {
  await loadAllRendererPlugins(plugins);
  disposePlaybackBridge = setupPlaybackRendererBridge(
    ipcRenderer as unknown as PlaybackIpcRendererLike,
    {
      getLocale,
      subscribeContextChanges: (listener) => {
        const onLocaleChanged = () => listener();
        const onAdminVideoChanged = (
          _event: Electron.IpcRendererEvent,
          payload: { videoId?: string },
        ) => listener(payload?.videoId);
        ipcRenderer.on(APP_EVENTS.localeChanged, onLocaleChanged);
        ipcRenderer.on(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
        return () => {
          ipcRenderer.removeListener(APP_EVENTS.localeChanged, onLocaleChanged);
          ipcRenderer.removeListener(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
        };
      },
    },
  );
});

window.addEventListener('unload', () => {
  disposePlaybackBridge?.();
  disposePlaybackBridge = undefined;
  void unloadAllRendererPlugins();
}, { once: true });
