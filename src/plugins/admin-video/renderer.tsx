import { ipcRenderer } from 'electron';
import { render } from 'solid-js/web';
import type { RendererContext } from '../../types/plugins.js';
import { injectAdminStyles } from '../../admin/components/styles.js';
import { VideoDrawer, type DraftData } from './components/VideoDrawer.js';
import { installVideoChannelBridge } from './channel-bridge.js';
import type { AdminVideoData } from './types.js';
import { getPageVideoId } from '../../lib/youtube-dom/video-id.js';
import { waitForElement } from '../../lib/youtube-dom/wait-for-element.js';
import { APP_EVENTS } from '../../shared/app-events.js';

// In-memory drafts keyed by videoId. Survives drawer open/close within the
// session so users don't lose in-progress form data; cleared on commit.
const drafts = new Map<string, DraftData>();

const BUTTON_ID = 'kanade-admin-video-btn';
const DRAWER_ID = 'kanade-admin-video-drawer';

export function setupRenderer(ctx: RendererContext): () => void {
  injectAdminStyles();
  const disposeChannelBridgeInstall = installVideoChannelBridge();
  let currentVideoId: string | null = null;
  let requestId = 0;
  let disposeDrawer: (() => void) | null = null;
  const lifecycle = new AbortController();

  async function onNavigate(): Promise<void> {
    const videoId = getPageVideoId();
    removeUI();
    currentVideoId = videoId;
    if (!videoId) return;
    const myRequest = ++requestId;

    // Gate: hide admin UI entirely unless the API key is valid.
    const authResp = (await ctx.ipc.invoke('check-auth')) as { valid?: boolean } | null;
    if (myRequest !== requestId) return;
    if (!authResp?.valid) return;

    const stateResp = (await ctx.ipc.invoke('get-video-state', { videoId })) as
      | { ok: true; data: { registered: boolean; video?: AdminVideoData } }
      | { ok: false; error: { code: string; message: string } };
    if (myRequest !== requestId) return;

    const registered = stateResp.ok ? stateResp.data.registered : false;
    const initialData: AdminVideoData | null = stateResp.ok ? (stateResp.data.video ?? null) : null;

    await waitForElement('ytd-watch-metadata', { signal: lifecycle.signal });
    if (myRequest !== requestId) return;

    mountButton(videoId, registered, initialData);
  }

  function mountButton(videoId: string, registered: boolean, initialData: AdminVideoData | null): void {
    removeUI();
    const btn = document.createElement('button');
    btn.id = BUTTON_ID;
    btn.className = `kanade-admin-fab ${registered ? 'kanade-admin-fab--edit' : ''}`;
    btn.textContent = registered ? '✎' : '+';
    btn.title = registered ? '이 영상 편집' : '이 영상 등록';
    btn.onclick = () => openDrawer(videoId, registered ? 'edit' : 'create', initialData);
    document.body.appendChild(btn);
  }

  function openDrawer(videoId: string, mode: 'create' | 'edit', initialData: AdminVideoData | null): void {
    closeDrawer();
    const container = document.createElement('div');
    container.id = DRAWER_ID;
    document.body.appendChild(container);
    const dispose = render(
      () => (
        <VideoDrawer
          videoId={videoId}
          mode={mode}
          initialData={initialData}
          ctx={ctx}
          initialDraft={drafts.get(videoId) ?? null}
          onDraftChange={(d) => drafts.set(videoId, d)}
          onDraftDiscard={() => drafts.delete(videoId)}
          onClose={closeDrawer}
          onCommitted={() => {
            drafts.delete(videoId);
            closeDrawer();
            void onNavigate();
          }}
        />
      ),
      container!,
    );
    disposeDrawer = dispose;
  }

  function closeDrawer(): void {
    const dispose = disposeDrawer;
    disposeDrawer = null;
    dispose?.();
    document.getElementById(DRAWER_ID)?.remove();
  }

  function removeUI(): void {
    document.getElementById(BUTTON_ID)?.remove();
    closeDrawer();
  }

  const onNavigationFinished = () => {
    currentVideoId = null;
    void onNavigate();
  };
  const onLoad = () => { void onNavigate(); };
  const onSettingsChanged = () => { void onNavigate(); };
  document.addEventListener('yt-navigate-finish', onNavigationFinished);
  window.addEventListener('load', onLoad);

  // Re-check auth and re-mount (or unmount) whenever settings change.
  ipcRenderer.on(APP_EVENTS.settingsChanged, onSettingsChanged);

  return () => {
    lifecycle.abort();
    requestId += 1;
    document.removeEventListener('yt-navigate-finish', onNavigationFinished);
    window.removeEventListener('load', onLoad);
    ipcRenderer.removeListener(APP_EVENTS.settingsChanged, onSettingsChanged);
    disposeChannelBridgeInstall();
    removeUI();
  };
}
