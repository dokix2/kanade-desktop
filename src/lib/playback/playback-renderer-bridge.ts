import type { Locale } from '../../i18n/index.js';
import { resolvePlaybackChannelUc } from '../youtube-dom/owner-channels.js';
import { PLAYBACK_IPC } from '../../shared/playback-ipc.js';
import type { PlaybackCommandRequest } from './playback-coordinator.js';
import type { PlaybackObservation } from './playback-observation.js';
import {
  getPlaybackStateObserver,
  type PlaybackSnapshot,
} from './playback-state-observer.js';
import {
  applyPlaybackCommand,
  playbackNavigationAvailable,
  type PlaybackCommand,
} from './player-control.js';

type RendererListener = (_event: unknown, payload: unknown) => void;

export interface PlaybackIpcRendererLike {
  send(channel: string, payload: unknown): void;
  on(channel: string, listener: RendererListener): unknown;
  removeListener(channel: string, listener: RendererListener): unknown;
}

type PlaybackObserverLike = Readonly<{
  subscribe(listener: (snapshot: PlaybackSnapshot | null) => void): () => void;
}>;

export type PlaybackRendererBridgeDependencies = Readonly<{
  observer?: PlaybackObserverLike;
  applyCommand?: (command: PlaybackCommand) => Promise<boolean>;
  getLocale: () => Locale;
  getChannelId?: (videoId: string) => string | null;
  navigationAvailable?: (direction: 'previous' | 'next') => boolean;
  now?: () => number;
  subscribeContextChanges?: (listener: (videoId?: string) => void) => () => void;
  publicationId?: string;
}>;

export function setupPlaybackRendererBridge(
  ipc: PlaybackIpcRendererLike,
  dependencies: PlaybackRendererBridgeDependencies,
): () => void {
  const observer = dependencies.observer ?? getPlaybackStateObserver();
  const applyCommand = dependencies.applyCommand ?? applyPlaybackCommand;
  const getChannelId = dependencies.getChannelId ?? resolvePlaybackChannelUc;
  const navigationAvailable = dependencies.navigationAvailable ?? playbackNavigationAvailable;
  const now = dependencies.now ?? Date.now;
  const publicationId = dependencies.publicationId ?? createPublicationId();
  let sequence = 0;
  let latestSnapshot: PlaybackSnapshot | null = null;

  const send = (snapshot: PlaybackSnapshot | null): void => {
    const state = snapshot
      ? toPlaybackObservation(
          snapshot,
          dependencies.getLocale(),
          getChannelId(snapshot.videoId),
          now(),
          navigationAvailable('previous'),
          navigationAvailable('next'),
        )
      : null;
    ipc.send(PLAYBACK_IPC.state, { publicationId, sequence: ++sequence, state });
  };
  const publish = (snapshot: PlaybackSnapshot | null): void => {
    latestSnapshot = snapshot;
    send(snapshot);
  };

  const onCommand: RendererListener = (_event, payload) => {
    if (!isCommandRequest(payload)) return;
    void applyCommand(payload.command).then(
      (applied) => ipc.send(PLAYBACK_IPC.commandResult, applied
        ? { requestId: payload.requestId, ok: true }
        : { requestId: payload.requestId, ok: false, error: 'PLAYBACK_COMMAND_NOT_APPLIED' }),
      (error) => ipc.send(PLAYBACK_IPC.commandResult, {
        requestId: payload.requestId,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  };

  ipc.on(PLAYBACK_IPC.command, onCommand);
  const unsubscribe = observer.subscribe(publish);
  const unsubscribeContext = dependencies.subscribeContextChanges?.((videoId) => {
    if (videoId && latestSnapshot?.videoId !== videoId) return;
    send(latestSnapshot);
  });
  return () => {
    unsubscribeContext?.();
    unsubscribe();
    ipc.removeListener(PLAYBACK_IPC.command, onCommand);
  };
}

function createPublicationId(): string {
  return globalThis.crypto?.randomUUID?.()
    ?? `renderer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function toPlaybackObservation(
  snapshot: PlaybackSnapshot,
  uiLang: Locale,
  channelId: string | null,
  observedAt: number,
  canPrevious: boolean,
  canNext: boolean,
): PlaybackObservation {
  return {
    ...snapshot,
    uiLang,
    channelId,
    channelUrl: channelId
      ? `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`
      : null,
    canPrevious,
    canNext,
    observedAt,
  };
}

function isCommandRequest(value: unknown): value is PlaybackCommandRequest<PlaybackCommand> {
  if (!value || typeof value !== 'object') return false;
  const request = value as Record<string, unknown>;
  if (typeof request.requestId !== 'string') return false;
  if (!request.command || typeof request.command !== 'object') return false;
  return typeof (request.command as Record<string, unknown>).command === 'string';
}
