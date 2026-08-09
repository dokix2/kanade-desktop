import { ipcRenderer } from 'electron';

import {
  getPlaybackStateObserver,
  type PlaybackSnapshot,
} from '../../lib/playback/playback-state-observer.js';
import type { RendererContext } from '../../types/plugins.js';
import { getLocale } from '../../i18n/index.js';
import { resolvePlaybackChannelUc } from '../../lib/youtube-dom/owner-channels.js';
import { APP_EVENTS } from '../../shared/app-events.js';
import { applyMediaCommand, mediaNavigationAvailable } from './player-control.js';
import type {
  ObservedPlaybackState,
  RendererMediaCommand,
  RendererMediaCommandEnvelope,
  RendererMediaCommandResult,
} from './types.js';

export function setupMediaControlRenderer(ctx: RendererContext): () => void {
  const observer = getPlaybackStateObserver();
  const unsubscribePlayback = observer.subscribe((snapshot) => {
    if (!snapshot) {
      ctx.ipc.send('player-unavailable');
      return;
    }
    ctx.ipc.send('player-state', toObservedPlaybackState(snapshot));
  });

  const unsubscribeCommand = ctx.ipc.on('command', (...args) => {
    const envelope = args[0] as RendererMediaCommandEnvelope;
    void executeRendererMediaCommand(envelope).then((result) => {
      ctx.ipc.send('command-result', result);
      observer.refresh();
      if (!result.ok) console.warn('[media-control-api] command failed', result.error);
    });
  });

  const publishCurrent = (): void => {
    const snapshot = observer.current;
    if (snapshot) ctx.ipc.send('player-state', toObservedPlaybackState(snapshot));
    else ctx.ipc.send('player-unavailable');
  };
  const onLocaleChanged = (): void => {
    ctx.ipc.send('metadata-invalidated', { all: true });
    publishCurrent();
  };
  const onAdminVideoChanged = (
    _event: Electron.IpcRendererEvent,
    payload: { videoId?: string },
  ): void => {
    if (!payload?.videoId) return;
    ctx.ipc.send('metadata-invalidated', { videoId: payload.videoId });
    if (observer.current?.videoId === payload.videoId) publishCurrent();
  };
  const onSettingsChanged = (): void => ctx.ipc.send('integration-refresh');
  ipcRenderer.on(APP_EVENTS.localeChanged, onLocaleChanged);
  ipcRenderer.on(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
  ipcRenderer.on(APP_EVENTS.settingsChanged, onSettingsChanged);

  return () => {
    ipcRenderer.removeListener(APP_EVENTS.localeChanged, onLocaleChanged);
    ipcRenderer.removeListener(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
    ipcRenderer.removeListener(APP_EVENTS.settingsChanged, onSettingsChanged);
    unsubscribeCommand();
    unsubscribePlayback();
  };
}

/** Canonical-playback mode only forwards non-playback context invalidations. */
export function setupMediaControlContextRenderer(ctx: RendererContext): () => void {
  const onLocaleChanged = (): void => ctx.ipc.send('metadata-invalidated', { all: true });
  const onAdminVideoChanged = (
    _event: Electron.IpcRendererEvent,
    payload: { videoId?: string },
  ): void => {
    if (payload?.videoId) ctx.ipc.send('metadata-invalidated', { videoId: payload.videoId });
  };
  const onSettingsChanged = (): void => ctx.ipc.send('integration-refresh');
  ipcRenderer.on(APP_EVENTS.localeChanged, onLocaleChanged);
  ipcRenderer.on(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
  ipcRenderer.on(APP_EVENTS.settingsChanged, onSettingsChanged);
  return () => {
    ipcRenderer.removeListener(APP_EVENTS.localeChanged, onLocaleChanged);
    ipcRenderer.removeListener(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
    ipcRenderer.removeListener(APP_EVENTS.settingsChanged, onSettingsChanged);
  };
}

export async function executeRendererMediaCommand(
  envelope: RendererMediaCommandEnvelope,
  apply: (command: RendererMediaCommand) => Promise<boolean> = applyMediaCommand,
): Promise<RendererMediaCommandResult> {
  try {
    const applied = await apply(envelope.command);
    if (!applied) {
      return {
        commandId: envelope.commandId,
        ok: false,
        error: `Media command "${envelope.command.command}" could not be applied.`,
      };
    }
    return { commandId: envelope.commandId, ok: true };
  } catch (error) {
    return {
      commandId: envelope.commandId,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function toObservedPlaybackState(snapshot: PlaybackSnapshot): ObservedPlaybackState {
  const channelId = resolvePlaybackChannelUc(snapshot.videoId);
  return {
    videoId: snapshot.videoId,
    url: snapshot.url,
    title: snapshot.title,
    artist: snapshot.artist,
    channelId,
    channelUrl: channelId ? `https://www.youtube.com/channel/${encodeURIComponent(channelId)}` : null,
    uiLang: getLocale(),
    playing: snapshot.playing,
    paused: snapshot.paused,
    ended: snapshot.ended,
    positionSeconds: snapshot.currentTime,
    durationSeconds: Number.isFinite(snapshot.duration) && snapshot.duration > 0
      ? snapshot.duration
      : null,
    isLive: snapshot.isLive,
    loopEnabled: snapshot.loopEnabled,
    canPrevious: mediaNavigationAvailable('previous'),
    canNext: mediaNavigationAvailable('next'),
    observedAt: Date.now(),
  };
}
