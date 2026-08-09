import { ipcRenderer } from 'electron';

import {
  getPlaybackStateObserver,
  type PlaybackSnapshot,
} from '../../lib/playback/playback-state-observer.js';
import { getLocale } from '../../i18n/index.js';
import type { RendererContext } from '../../types/plugins.js';
import type { PlayerStateUpdate } from './types.js';
import { APP_EVENTS } from '../../shared/app-events.js';
import { resolvePlaybackChannelUc } from '../../lib/youtube-dom/owner-channels.js';

export function setupRenderer(ctx: RendererContext): () => void {
  const observer = getPlaybackStateObserver();
  const publish = (snapshot: PlaybackSnapshot | null): void => {
    if (!snapshot) {
      ctx.ipc.send('clear-player');
      return;
    }
    ctx.ipc.send('update-player-state', toDiscordPlayerState(snapshot));
  };
  const unsubscribePlayback = observer.subscribe(publish);

  // Locale is consumer-specific rather than playback state. Replay the same
  // canonical snapshot with the new locale before invalidating resolved data.
  const onLocaleChanged = () => {
    publish(observer.current);
    ctx.ipc.send('invalidate-all-presence');
  };

  const onAdminVideoChanged = (_event: Electron.IpcRendererEvent, payload: { videoId?: string }) => {
    if (payload?.videoId) ctx.ipc.send('invalidate-presence', payload);
  };
  ipcRenderer.on(APP_EVENTS.localeChanged, onLocaleChanged);
  ipcRenderer.on(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);

  return () => {
    unsubscribePlayback();
    ipcRenderer.removeListener(APP_EVENTS.localeChanged, onLocaleChanged);
    ipcRenderer.removeListener(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
  };
}

/** Canonical-playback mode only forwards metadata context invalidations. */
export function setupPresenceContextRenderer(ctx: RendererContext): () => void {
  const onLocaleChanged = (): void => ctx.ipc.send('invalidate-all-presence');
  const onAdminVideoChanged = (
    _event: Electron.IpcRendererEvent,
    payload: { videoId?: string },
  ): void => {
    if (payload?.videoId) ctx.ipc.send('invalidate-presence', payload);
  };
  ipcRenderer.on(APP_EVENTS.localeChanged, onLocaleChanged);
  ipcRenderer.on(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
  return () => {
    ipcRenderer.removeListener(APP_EVENTS.localeChanged, onLocaleChanged);
    ipcRenderer.removeListener(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
  };
}

export function toDiscordPlayerState(snapshot: PlaybackSnapshot): PlayerStateUpdate {
  const channelId = resolvePlaybackChannelUc(snapshot.videoId);
  return {
    videoId: snapshot.videoId,
    url: snapshot.url,
    paused: snapshot.paused,
    currentTime: snapshot.currentTime,
    duration: snapshot.duration,
    ended: snapshot.ended,
    uiLang: getLocale(),
    domTitle: snapshot.title,
    domChannel: snapshot.artist,
    channelId,
    channelUrl: channelId ? `https://www.youtube.com/channel/${encodeURIComponent(channelId)}` : null,
    isLive: snapshot.isLive,
  };
}
