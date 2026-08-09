import { ipcRenderer } from 'electron';
import type { RendererContext } from '../../types/plugins.js';
import type { VideoResponse } from './types.js';
import { createPanel, removePanel } from './components/panel.js';
import { setLocale, getLocale, detectLocale, type Locale } from '../../i18n/index.js';
import { getPageVideoId } from '../../lib/youtube-dom/video-id.js';
import { waitForElement } from '../../lib/youtube-dom/wait-for-element.js';
import { APP_EVENTS } from '../../shared/app-events.js';

export function setupRenderer(ctx: RendererContext): () => void {
  let currentVideoId: string | null = null;
  let requestId = 0; // Monotonic counter to cancel stale requests
  const lifecycle = new AbortController();

  async function onNavigate(force = false): Promise<void> {
    const videoId = getPageVideoId();

    if (!videoId) {
      removePanel();
      currentVideoId = null;
      return;
    }

    if (videoId === currentVideoId && !force) return;
    currentVideoId = videoId;

    const myRequestId = ++requestId;

    removePanel();

    const lang = getLocale();

    const raw = (await ctx.ipc.invoke('fetch-video', {
      videoId,
      lang,
    })) as { data: VideoResponse } | null;

    if (myRequestId !== requestId) return;

    const data = raw?.data ?? null;
    if (!data || data.recordings.length === 0) return;

    const metadata = await waitForElement('ytd-watch-metadata', {
      signal: lifecycle.signal,
    });
    if (myRequestId !== requestId || !metadata) return;

    removePanel();

    const panel = await createPanel(data, videoId, lang, ctx);
    if (myRequestId !== requestId) return;

    metadata.parentElement?.insertBefore(panel, metadata.nextSibling);
  }

  // yt-navigate-finish is the primary event for YouTube SPA navigation
  const onNavigationFinished = () => {
    currentVideoId = null;
    void onNavigate(true);
  };
  document.addEventListener('yt-navigate-finish', onNavigationFinished);

  // load as fallback for initial page load only
  const onLoad = () => { void onNavigate(); };
  window.addEventListener('load', onLoad);

  // Subscribe to cross-plugin data change broadcasts.
  // Uses raw ipcRenderer because ctx.ipc scopes to own plugin id.
  const onAdminVideoChanged = () => {
    currentVideoId = null;
    void onNavigate(true);
  };
  const onSettingsChanged = () => {
    currentVideoId = null;
    void onNavigate(true);
  };
  const onLocaleChanged = (_event: Electron.IpcRendererEvent, newLocale: Locale | null) => {
    setLocale(newLocale ?? detectLocale());
    currentVideoId = null;
    void onNavigate(true);
  };
  ipcRenderer.on(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
  ipcRenderer.on(APP_EVENTS.settingsChanged, onSettingsChanged);
  ipcRenderer.on(APP_EVENTS.localeChanged, onLocaleChanged);

  return () => {
    lifecycle.abort();
    requestId += 1;
    document.removeEventListener('yt-navigate-finish', onNavigationFinished);
    window.removeEventListener('load', onLoad);
    ipcRenderer.removeListener(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
    ipcRenderer.removeListener(APP_EVENTS.settingsChanged, onSettingsChanged);
    ipcRenderer.removeListener(APP_EVENTS.localeChanged, onLocaleChanged);
    removePanel();
  };
}
