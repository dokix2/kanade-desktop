import { ipcRenderer } from 'electron';

import { getLocale } from '../../i18n/index.js';
import type {
  PlaybackMetadataInput,
  ResolvedPlaybackMetadata,
} from '../../lib/playback/playback-metadata-resolver.js';
import {
  getPlaybackStateObserver,
  type PlaybackSnapshot,
} from '../../lib/playback/playback-state-observer.js';
import {
  PlaybackCommandClient,
  type PlaybackCommandIpcRendererLike,
} from '../../lib/playback/playback-command-client.js';
import { resolvePlaybackChannelUc } from '../../lib/youtube-dom/owner-channels.js';
import { APP_EVENTS } from '../../shared/app-events.js';
import type { RendererContext } from '../../types/plugins.js';
import { SystemMediaSessionController } from './controller.js';
import type {
  MetadataInvalidation,
  SystemMetadataRequest,
  SystemMetadataResponse,
} from './types.js';
import { PLAYBACK_IPC } from '../../shared/playback-ipc.js';

export function setupSystemMediaSessionRenderer(ctx: RendererContext): () => void {
  const session = navigator.mediaSession;
  if (!session || typeof MediaMetadata !== 'function') {
    console.warn('[system-media-session] Media Session API is unavailable');
    return () => undefined;
  }

  const observer = getPlaybackStateObserver();
  const commandClient = new PlaybackCommandClient(
    ipcRenderer as unknown as PlaybackCommandIpcRendererLike,
  );
  const controller = new SystemMediaSessionController(
    session,
    (command) => commandClient.execute(command),
    (init) => new MediaMetadata(init),
  );
  let currentSnapshot: PlaybackSnapshot | null = null;
  let currentMetadata: SystemMetadataResponse | null = null;
  let lastRequestSignature = '';
  let nextRequestId = 0;
  let active = (globalThis as unknown as { kanadeMode?: string }).kanadeMode !== 'session';
  if (active) controller.start();

  const requestMetadata = (force = false): void => {
    if (!active) return;
    const snapshot = currentSnapshot;
    if (!snapshot || snapshot.ended) return;
    const input = toPlaybackMetadataInput(snapshot);
    const signature = JSON.stringify(input);
    if (!force && signature === lastRequestSignature) return;
    lastRequestSignature = signature;
    const request: SystemMetadataRequest = {
      requestId: `system-media-${++nextRequestId}`,
      input,
    };
    ctx.ipc.send('resolve-metadata', request);
  };

  const unsubscribePlayback = observer.subscribe((snapshot) => {
    const identityChanged = currentSnapshot?.videoId !== snapshot?.videoId;
    currentSnapshot = snapshot;
    if (identityChanged) {
      currentMetadata = null;
      lastRequestSignature = '';
    }
    if (active) {
      controller.update(snapshot, matchingMetadata(snapshot, currentMetadata));
      requestMetadata();
    }
  });

  const unsubscribeMetadata = ctx.ipc.on('metadata-resolved', (...args) => {
    const response = args[0] as SystemMetadataResponse;
    if (!currentSnapshot || response.videoId !== currentSnapshot.videoId) return;
    if (response.uiLang !== getLocale()) return;
    currentMetadata = response;
    controller.update(currentSnapshot, response.metadata);
  });

  const invalidateAndRefresh = (request: MetadataInvalidation): void => {
    currentMetadata = null;
    lastRequestSignature = '';
    ctx.ipc.send('metadata-invalidated', request);
    controller.update(currentSnapshot, null);
    requestMetadata(true);
  };
  const onLocaleChanged = (): void => invalidateAndRefresh({ all: true });
  const onAdminVideoChanged = (
    _event: Electron.IpcRendererEvent,
    payload: { videoId?: string },
  ): void => {
    if (!payload?.videoId) return;
    ctx.ipc.send('metadata-invalidated', { videoId: payload.videoId } satisfies MetadataInvalidation);
    if (currentSnapshot?.videoId !== payload.videoId) return;
    currentMetadata = null;
    lastRequestSignature = '';
    controller.update(currentSnapshot, null);
    requestMetadata(true);
  };
  ipcRenderer.on(APP_EVENTS.localeChanged, onLocaleChanged);
  ipcRenderer.on(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
  const onOwnership = (_event: Electron.IpcRendererEvent, payload: { active?: boolean }) => {
    const next = payload?.active === true;
    if (next === active) return;
    active = next;
    if (active) {
      controller.start();
      controller.update(currentSnapshot, matchingMetadata(currentSnapshot, currentMetadata));
      requestMetadata(true);
    } else {
      controller.stop();
    }
  };
  ipcRenderer.on(PLAYBACK_IPC.ownership, onOwnership);

  return () => {
    ipcRenderer.removeListener(APP_EVENTS.localeChanged, onLocaleChanged);
    ipcRenderer.removeListener(APP_EVENTS.adminVideoDataChanged, onAdminVideoChanged);
    ipcRenderer.removeListener(PLAYBACK_IPC.ownership, onOwnership);
    unsubscribeMetadata();
    unsubscribePlayback();
    commandClient.dispose();
    controller.stop();
  };
}

export function toPlaybackMetadataInput(snapshot: PlaybackSnapshot): PlaybackMetadataInput {
  const channelId = resolvePlaybackChannelUc(snapshot.videoId);
  return {
    videoId: snapshot.videoId,
    url: snapshot.url,
    uiLang: getLocale(),
    domTitle: snapshot.title,
    domChannel: snapshot.artist,
    channelId,
    channelUrl: channelId
      ? `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`
      : null,
  };
}

function matchingMetadata(
  snapshot: PlaybackSnapshot | null,
  response: SystemMetadataResponse | null,
): ResolvedPlaybackMetadata | null {
  return snapshot && response?.videoId === snapshot.videoId ? response.metadata : null;
}
