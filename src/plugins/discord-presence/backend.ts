import type { BackendContext } from '../../types/plugins.js';
import { store, getPresenceConfig } from '../../config/store.js';
import { DiscordService } from './discord-service.js';
import { TimerManager } from './timer-manager.js';
import { PresenceController } from './presence-controller.js';
import type { PlayerStateUpdate, PresenceConfig } from './types.js';
import type { PlaybackMetadataProvider } from '../../lib/playback/playback-metadata-service.js';
import type { PlaybackObservation } from '../../lib/playback/playback-observation.js';
import type { PlaybackCommand } from '../../lib/playback/player-control.js';
import type { PlaybackCoordinatorPort } from '../../lib/playback/playback-coordinator.js';

let controller: PresenceController | null = null;
let discord: DiscordService | null = null;
let disposePlayback: (() => void) | null = null;

export function setupBackend(
  ctx: BackendContext,
  metadataProvider?: PlaybackMetadataProvider,
  playbackCoordinator?: PlaybackCoordinatorPort<PlaybackObservation, PlaybackCommand>,
): void {
  const getApiBase = (): string => store.get('kanade').apiBase;
  const timerManager = new TimerManager();

  const initialConfig = getPresenceConfig();
  discord = new DiscordService(initialConfig);
  controller = new PresenceController(
    discord,
    timerManager,
    getApiBase,
    getPresenceConfig,
    metadataProvider,
  );

  if (initialConfig.enabled) discord.connect();

  if (playbackCoordinator) {
    disposePlayback = playbackCoordinator.subscribe(({ state }) => {
      if (state) void controller?.onPlayerStateUpdate(toDiscordPlayerState(state));
      else controller?.onClearPlayer();
    });
  } else {
    ctx.ipc.on('update-player-state', (...args: unknown[]) => {
      const snapshot = args[0] as PlayerStateUpdate;
      void controller?.onPlayerStateUpdate(snapshot);
    });

    ctx.ipc.on('clear-player', () => {
      controller?.onClearPlayer();
    });
  }

  // Renderer forwards the cross-plugin `admin-video:data-changed` broadcast
  // here so we can drop the cached resolution and re-fetch fresh DB data.
  ctx.ipc.on('invalidate-presence', (...args: unknown[]) => {
    const payload = args[0] as { videoId?: string } | undefined;
    if (payload?.videoId) controller?.invalidate(payload.videoId);
  });

  // Locale change wipes every cached resolution (each was fetched in the old
  // uiLang). Renderer dispatches `update-player-state` first so the controller's
  // lastSnapshot.uiLang is fresh when `resolvePending` runs.
  ctx.ipc.on('invalidate-all-presence', () => {
    controller?.invalidateAll();
  });
}

/**
 * Called directly from `src/index.ts` when settings are saved.
 * The global `settings:changed` event is a Main→Renderer broadcast, so Main
 * itself can't receive it via `ipcMain.on` — hence this exported helper is
 * invoked directly from index.ts instead.
 */
export function applyPresenceConfigChange(newPresence: PresenceConfig | undefined): void {
  if (!discord || !newPresence) return;
  discord.applyConfig(newPresence);
  const wasConnected = discord.isConnectedAndReady();
  if (newPresence.enabled && !wasConnected) discord.connect();
  else if (!newPresence.enabled && wasConnected) discord.disconnect();
}

export function stopBackend(): void {
  disposePlayback?.();
  disposePlayback = null;
  discord?.disconnect();
  discord = null;
  controller = null;
}

export function toDiscordPlayerState(state: PlaybackObservation): PlayerStateUpdate {
  return {
    videoId: state.videoId,
    url: state.url,
    paused: state.paused,
    currentTime: state.currentTime,
    duration: state.duration,
    ended: state.ended,
    uiLang: state.uiLang,
    domTitle: state.title,
    domChannel: state.artist,
    channelId: state.channelId,
    channelUrl: state.channelUrl,
    isLive: state.isLive,
  };
}
