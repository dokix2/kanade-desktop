// src/plugins/session-room/renderer-browse/plugin.tsx
import { render } from 'solid-js/web';
import { createSignal, createEffect } from 'solid-js';
import type { RendererContext } from '../../../types/plugins.js';
import { CreateDialog, JoinDialog } from './dialogs.jsx';
import { SessionBanner } from './session-banner.jsx';
import { setupAddToQueueButtons } from './add-to-queue-button.js';
import { setupMuteMutex } from './mute-mutex.js';
import { mountToastContainer, showToast, type ToastKind } from '../renderer-shared/toast.jsx';
import { detectYouTubeTheme, subscribeYouTubeTheme } from '../shared/theme-detect.js';
import { t } from '../../../i18n/index.js';
import { getCurrentVideoId } from '../../../lib/youtube-dom/video-id.js';
import { createCleanupStack, type Cleanup } from '../../../lib/lifecycle/cleanup-stack.js';
import { BROWSE_RENDERER_STYLES } from './styles.js';
import { addCurrentVideoToQueue, promoteInitialVideo } from './current-video-queue.js';


export async function setupBrowseRenderer(ctx: RendererContext): Promise<Cleanup | void> {
  if ((window as unknown as { kanadeMode?: string }).kanadeMode === 'session') {
    return; // skip in session window
  }

  // preload runs before document.body exists. Wait until DOM is ready before
  // mounting the overlay root.
  if (!document.body) {
    await new Promise<void>((resolve) => {
      document.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
    });
  }

  const resources = createCleanupStack();
  let active = true;
  resources.add(() => { active = false; });

  try {
    const styleEl = document.createElement('style');
    styleEl.textContent = BROWSE_RENDERER_STYLES;
    document.head.appendChild(styleEl);
    resources.add(() => styleEl.remove());

    resources.add(mountToastContainer());

    const root = document.createElement('div');
    root.id = 'kanade-session-overlay';
    document.body.appendChild(root);
    resources.add(() => {
      delete document.body.dataset.kanadeSession;
      root.remove();
    });

    root.dataset.theme = detectYouTubeTheme();
    resources.add(subscribeYouTubeTheme((theme) => {
      root.dataset.theme = theme;
    }));

    const [createOpen, setCreateOpen] = createSignal(false);
    const [sessionActive, setSessionActive] = createSignal(false);
    const [joinOpen, setJoinOpen] = createSignal(false);
    const [hostName, setHostName] = createSignal('');
    const [memberCount, setMemberCount] = createSignal(0);
    const [defaultName, setDefaultName] = createSignal('');
    const [clipboardCode, setClipboardCode] = createSignal('');
    const [canAddCurrent, setCanAddCurrent] = createSignal(/^\/watch/.test(location.pathname));

    const updateAddCurrent = () => setCanAddCurrent(/^\/watch/.test(location.pathname));
    window.addEventListener('yt-navigate-finish', updateAddCurrent);
    window.addEventListener('popstate', updateAddCurrent);
    resources.add(() => {
      window.removeEventListener('yt-navigate-finish', updateAddCurrent);
      window.removeEventListener('popstate', updateAddCurrent);
    });

    const tryReadClipboard = async (): Promise<void> => {
      try {
        const txt = (await navigator.clipboard.readText()).trim();
        if (/^[0-9a-z]{6}$/.test(txt)) setClipboardCode(txt);
        else setClipboardCode('');
      } catch (e) {
        // clipboard read denied or unavailable — keep clipboardCode empty
        console.warn('[session-room] clipboard read failed', e);
        setClipboardCode('');
      }
    };

    const refreshDisplayName = async (): Promise<void> => {
      try {
        const name = (await ctx.ipc.invoke('getDisplayName')) as string;
        setDefaultName(name ?? '');
      } catch (e) {
        console.warn('[session-room] getDisplayName failed', e);
        setDefaultName('');
      }
    };

    resources.add(ctx.ipc.on('open-create-dialog', () => {
      void refreshDisplayName().then(() => setCreateOpen(true));
    }));

    resources.add(ctx.ipc.on('open-join-dialog', () => {
      void Promise.all([refreshDisplayName(), tryReadClipboard()]).then(() => setJoinOpen(true));
    }));

    type IpcMember = { memberKey: string; displayName: string; isHost: boolean };
    type IpcState = { room: { code?: string } | null; members?: IpcMember[] };

    let prevState: IpcState | null = null;
    let selfLeaving = false; // suppress "session closed" toast on user-initiated leave
    const initiateLeave = (): void => {
      selfLeaving = true;
      void ctx.ipc.invoke('leave').catch((e) => {
        selfLeaving = false; // leave didn't actually happen — re-arm toast
        console.warn('[session-room] leave failed', e);
      });
    };

    resources.add(ctx.ipc.on('state-changed', (state) => {
      const s = state as IpcState;

      // Diff against previous state (skip on first bootstrap)
      if (prevState !== null) {
        const prevHost = (prevState.members ?? []).find((m) => m.isHost);
        const newHost = (s.members ?? []).find((m) => m.isHost);
        // Host changed: both exist and memberKey differs
        if (prevHost && newHost && prevHost.memberKey !== newHost.memberKey) {
          showToast(t('session.toastHostChanged', { name: newHost.displayName }), 'info');
        }
        // Session closed: previous room was non-null, new room is null.
        // Skip if the user themselves clicked Leave — only externally-induced
        // session ends should trigger the toast.
        if (prevState.room && !s.room) {
          if (!selfLeaving) {
            showToast(t('session.toastSessionClosed'), 'warn');
          }
          selfLeaving = false;
        }
      }
      prevState = s;

      setSessionActive(!!s.room);
      const members = s.members ?? [];
      const host = members.find((m) => m.isHost);
      setHostName(host?.displayName ?? '');
      setMemberCount(members.length);
    }));

    // Menu actions (src/index.ts Session menu) fan out via webContents.send to
    // this renderer. Bounce them back as plugin IPC the main process actually
    // handles. (copy-code is handled main-side via ipcMain.emit because clipboard
    // API requires document focus that a native menu click can briefly steal.)
    resources.add(ctx.ipc.on('show-session-window', () => {
      ctx.ipc.send('showSessionWindow');
    }));
    resources.add(ctx.ipc.on('add-current-video', () => {
      void addCurrentVideoToQueue(ctx);
    }));
    resources.add(ctx.ipc.on('leave', () => {
      initiateLeave();
    }));

    resources.add(ctx.ipc.on('toast', (p) => {
      const payload = p as { text: string; kind?: ToastKind };
      showToast(payload.text, payload.kind ?? 'info');
    }));

    void ctx.ipc.invoke('getState').then(
      (state) => {
        if (!active) return;
        if (prevState !== null) return; // state-changed arrived first
        const s = state as IpcState;
        prevState = s;
        setSessionActive(!!s.room);
        const members = s.members ?? [];
        const host = members.find((m) => m.isHost);
        setHostName(host?.displayName ?? '');
        setMemberCount(members.length);
      },
      (e) => console.warn('[session-room] getState failed', e),
    );

    resources.add(setupAddToQueueButtons(ctx));
    resources.add(setupMuteMutex(sessionActive));

    resources.add(render(() => {
      // Mirror sessionActive onto a body data attribute so add-to-queue CSS
      // can hover-gate the +큐 button without a JS round-trip per card.
      createEffect(() => {
        if (sessionActive()) document.body.dataset.kanadeSession = 'active';
        else delete document.body.dataset.kanadeSession;
      });
      return (
      <>
        <SessionBanner
          active={sessionActive()}
          hostName={hostName()}
          memberCount={memberCount()}
          canAddCurrent={canAddCurrent()}
          onShowSession={() => ctx.ipc.send('showSessionWindow')}
          onLeave={initiateLeave}
          onAddCurrent={() => { void addCurrentVideoToQueue(ctx); }}
        />
        <CreateDialog
          open={createOpen()}
          onClose={() => setCreateOpen(false)}
          defaultDisplayName={defaultName()}
          onSubmit={async (a) => {
            const initialVideoId = getCurrentVideoId();
            await ctx.ipc.invoke('create', {
              displayName: a.displayName,
              initialVideoId,
            });
            // Fire-and-forget — the session window is already open and loading
            // the video; we just need the queue + currentItem state to follow.
            // Awaiting here would block the dialog close on a couple of realtime
            // round-trips for no user benefit.
            if (initialVideoId) {
              void promoteInitialVideo(ctx, initialVideoId);
            }
          }}
        />
        <JoinDialog
          open={joinOpen()}
          onClose={() => setJoinOpen(false)}
          defaultDisplayName={defaultName()}
          defaultCode={clipboardCode()}
          onSubmit={async (a) => {
            await ctx.ipc.invoke('join', {
              displayName: a.displayName,
              roomCode: a.roomCode,
            });
          }}
        />
      </>
      );
    }, root));

    console.log('[session-room] browse renderer started');
    return () => resources.dispose();
  } catch (error) {
    resources.dispose();
    throw error;
  }
}
