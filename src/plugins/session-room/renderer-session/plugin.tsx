import { render } from 'solid-js/web';
import { createSignal } from 'solid-js';
import type { RendererContext } from '../../../types/plugins.js';
import { SessionPanel, type PanelState } from './session-panel/SessionPanel.jsx';
import { usePanelMode } from './session-panel/use-panel-mode.js';
import { AdBanner } from './ad-banner.jsx';
import { setupHostPlayerSync } from './player-sync-host.js';
import { setupGuestPlayerSync } from './player-sync-guest.js';
import { observeAdState } from './ad-detector.js';
import { setupClickInterceptor } from './click-interceptor.js';
import { disableAutoplay } from './autoplay-disable.js';
import { mountToastContainer, showToast, type ToastKind } from '../renderer-shared/toast.jsx';
import { detectYouTubeTheme, subscribeYouTubeTheme } from '../shared/theme-detect.js';
import { t } from '../../../i18n/index.js';
import { createCleanupStack, type Cleanup } from '../../../lib/lifecycle/cleanup-stack.js';
import { SESSION_RENDERER_STYLES } from './styles.js';
import { setupGuestInteractionGuard } from './guest-interaction-guard.js';
import { getPlaybackStateObserver } from '../../../lib/playback/playback-state-observer.js';
import type { PlaybackCommandResult } from '../../../lib/playback/playback-coordinator.js';


export async function setupSessionRenderer(ctx: RendererContext): Promise<Cleanup | void> {
  if ((window as unknown as { kanadeMode?: string }).kanadeMode !== 'session') return;

  // preload runs before document.body / head exists. Wait for DOM ready.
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
    styleEl.textContent = SESSION_RENDERER_STYLES;
    document.head.appendChild(styleEl);
    resources.add(() => styleEl.remove());

    resources.add(mountToastContainer());

    const root = document.createElement('div');
    document.body.appendChild(root);
    resources.add(() => root.remove());

    root.dataset.theme = detectYouTubeTheme();
    resources.add(subscribeYouTubeTheme((theme) => {
      root.dataset.theme = theme;
    }));

    type IpcMember = { memberKey: string; displayName: string; isHost: boolean };
    type IpcStateRaw = Record<string, unknown> & { room?: unknown; members?: IpcMember[] };

    let prevRaw: IpcStateRaw | null = null;
    const [state, setState] = createSignal<PanelState>(toPanelState({}));

    resources.add(ctx.ipc.on('state-changed', (s) => {
      const raw = s as IpcStateRaw;

      // Diff against previous state (skip on first bootstrap)
      if (prevRaw !== null) {
        const prevHost = (prevRaw.members ?? []).find((m) => m.isHost);
        const newHost = (raw.members ?? []).find((m) => m.isHost);
        if (prevHost && newHost && prevHost.memberKey !== newHost.memberKey) {
          showToast(t('session.toastHostChanged', { name: newHost.displayName }), 'info');
        }
        if (prevRaw.room && !raw.room) {
          showToast(t('session.toastSessionClosed'), 'warn');
        }
      }
      prevRaw = raw;

      setState(toPanelState(raw));
    }));

    resources.add(ctx.ipc.on('toast', (p) => {
      const payload = p as { text: string; kind?: ToastKind };
      showToast(payload.text, payload.kind ?? 'info');
    }));

    void ctx.ipc.invoke('getState').then(
      (s) => {
        if (!active) return;
        if (prevRaw !== null) return; // state-changed arrived first
        prevRaw = s as IpcStateRaw;
        setState(toPanelState(s as Record<string, unknown>));
      },
      (e) => console.warn('[session-room] getState failed', e),
    );

    resources.add(setupHostPlayerSync(ctx, () => state().isHost));
    resources.add(setupGuestPlayerSync(ctx, () => state().isHost));
    resources.add(setupClickInterceptor(
      (url) => ctx.ipc.send('routeToBrowse', { url }),
      () => state().lastPlayerState?.videoId ?? null,
    ));
    const playbackObserver = getPlaybackStateObserver();
    resources.add(setupGuestInteractionGuard({
      isGuest: () => !state().isHost,
      isSession: () => true,
      permission: () => state().permission,
      getDuration: () => playbackObserver.current?.duration ?? 0,
      execute: async (command) => {
        const result = await ctx.ipc.invoke('player.command', { command }) as PlaybackCommandResult;
        return result.ok;
      },
      onRejected: () => showToast(t('session.toastPlaybackHostOnly'), 'warn'),
    }));

    const [iAmInAd, setIAmInAd] = createSignal(false);
    resources.add(observeAdState(setIAmInAd));
    resources.add(disableAutoplay());

    const hostInAd = () => state().lastPlayerState?.isAd ?? false;

    // Panel open/peek/pinned state — see use-panel-mode.ts.
    const panel = usePanelMode({ initial: 'pinned' });
    resources.add(panel.dispose);

    // R4: window blur closes PEEK immediately (PINNED stays).
    const onWindowBlur = () => panel.windowBlur();
    window.addEventListener('blur', onWindowBlur);
    resources.add(() => window.removeEventListener('blur', onWindowBlur));

    // Cmd+Shift+P (mac) / Ctrl+Shift+P (Win/Linux) toggles pin.
    // CLOSED → PINNED, PEEK → PINNED (promote), PINNED → CLOSED.
    const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
    const onKeydown = (e: KeyboardEvent) => {
      const cmd = isMac ? e.metaKey : e.ctrlKey;
      if (cmd && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
        e.preventDefault();
        panel.togglePin();
      }
    };
    document.addEventListener('keydown', onKeydown, true);
    resources.add(() => document.removeEventListener('keydown', onKeydown, true));

    // host.loadVideo IPC removed — main now drives the session window directly
    // via webContents.loadURL in broadcastHostLoad (same pattern as guest catch-up).

    resources.add(render(
      () => (
        <>
          <SessionPanel
            ctx={ctx}
            state={state}
            mode={panel.mode}
            onToggle={panel.togglePin}
            onToggleHover={panel.setToggleHovered}
            onPanelHover={panel.setPanelHovered}
            onFocusInside={panel.setFocusInside}
          />
          <AdBanner hostInAd={hostInAd()} iAmInAd={iAmInAd()} />
        </>
      ),
      root,
    ));

    console.log('[session-room] session renderer started');
    return () => resources.dispose();
  } catch (error) {
    resources.dispose();
    throw error;
  }
}

function toPanelState(raw: Record<string, unknown>): PanelState {
  const members = (raw.members as PanelState['members']) ?? [];
  const host = members.find((m) => m.isHost);
  return {
    queue: (raw.queue as PanelState['queue']) ?? [],
    currentItemId: (raw.currentItemId as PanelState['currentItemId']) ?? null,
    members,
    isHost: !!raw.isHost,
    myMemberKey: (raw.myMemberKey as string) ?? '',
    permission: (raw.permission as PanelState['permission']) ?? 'playlist',
    roomCode: ((raw.room as { code?: string } | null)?.code) ?? '',
    hostName: host?.displayName ?? '',
    lastPlayerState: (raw.lastPlayerState as PanelState['lastPlayerState']) ?? null,
    chatMessages: (raw.chatMessages as PanelState['chatMessages']) ?? [],
    isHostAbsent: !!raw.isHostAbsent,
  };
}
