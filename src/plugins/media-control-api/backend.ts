import type { BackendContext } from '../../types/plugins.js';
import type {
  PlaybackMetadataProvider,
} from '../../lib/playback/playback-metadata-service.js';
import type {
  ResolvedPlaybackMetadata,
} from '../../lib/playback/playback-metadata-resolver.js';
import {
  MEDIA_CONTROL_PROTOCOL_VERSION,
  type MediaControlCommand,
  type MediaControlState,
  type PlaybackState,
} from './protocol.js';
import { MediaControlServer } from './server.js';
import type {
  ObservedPlaybackState,
  RendererMediaCommand,
  RendererMediaCommandResult,
} from './types.js';
import type { NativePictureInPictureState } from '../../lib/playback/native-picture-in-picture.js';
import type {
  PlaybackCoordinatorPort,
} from '../../lib/playback/playback-coordinator.js';
import type { PlaybackObservation } from '../../lib/playback/playback-observation.js';
import type { PlaybackCommand } from '../../lib/playback/player-control.js';

const RENDERER_COMMAND_TIMEOUT_MS = 2_000;

type PendingRendererCommand = Readonly<{
  resolve: () => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}>;

let activeBackend: MediaControlBackend | null = null;

export interface MediaControlIntegrations {
  getDiscordEnabled(): boolean;
  setDiscordEnabled(enabled: boolean): void | Promise<void>;
  getNativePictureInPictureState(): NativePictureInPictureState;
  setNativePictureInPictureEnabled(enabled: boolean): void | Promise<void>;
}

export class MediaControlBackend {
  private observed: ObservedPlaybackState | null = null;
  private metadata: ResolvedPlaybackMetadata | null = null;
  private revision = 0;
  private readonly server: MediaControlServer;
  private readonly pendingRendererCommands = new Map<string, PendingRendererCommand>();
  private nextRendererCommandId = 0;
  private disposeCommandResult: (() => void) | undefined;
  private disposePlayback: (() => void) | undefined;

  constructor(
    private readonly ctx: BackendContext,
    socketPath: string,
    private readonly integrations: MediaControlIntegrations,
    private readonly metadataProvider?: PlaybackMetadataProvider,
    private readonly playbackCoordinator?: PlaybackCoordinatorPort<PlaybackObservation, PlaybackCommand>,
    onError: (error: unknown) => void = (error) => console.error('[media-control-api]', error),
  ) {
    this.server = new MediaControlServer({
      socketPath,
      getState: () => this.state,
      onCommand: (command) => this.handleCommand(command),
      onError,
    });
  }

  get state(): MediaControlState {
    const nativePip = this.integrations.getNativePictureInPictureState();
    return {
      protocolVersion: MEDIA_CONTROL_PROTOCOL_VERSION,
      type: 'state',
      revision: this.revision,
      observedAt: this.observed?.observedAt ?? 0,
      playback: this.observed
        ? playbackState(this.observed, this.metadata ?? fallbackMetadata(this.observed))
        : unavailablePlayback(),
      integrations: { discordEnabled: this.integrations.getDiscordEnabled() },
      presentation: {
        nativePictureInPicture: {
          active: nativePip.active,
          available: nativePip.available,
          reason: nativePip.reason,
        },
        youtubeMiniplayer: nativePip.youtubeMiniplayer,
      },
    };
  }

  async start(): Promise<void> {
    if (this.playbackCoordinator) {
      this.disposePlayback = this.playbackCoordinator.subscribe(({ state }) => {
        if (state) void this.updatePlayback(observedPlaybackState(state));
        else this.clearPlayback();
      });
    } else {
      this.ctx.ipc.on('player-state', (...args) => {
        void this.updatePlayback(args[0] as ObservedPlaybackState);
      });
      this.ctx.ipc.on('player-unavailable', () => this.clearPlayback());
      this.disposeCommandResult = this.ctx.ipc.on('command-result', (...args) => {
        this.handleRendererCommandResult(args[0] as RendererMediaCommandResult);
      });
    }
    this.ctx.ipc.on('metadata-invalidated', (...args) => {
      void this.invalidateMetadata(args[0] as { all?: boolean; videoId?: string });
    });
    this.ctx.ipc.on('integration-refresh', () => this.refreshIntegrations());
    await this.server.start();
  }

  async stop(): Promise<void> {
    this.disposePlayback?.();
    this.disposePlayback = undefined;
    this.disposeCommandResult?.();
    this.disposeCommandResult = undefined;
    for (const commandId of [...this.pendingRendererCommands.keys()]) {
      this.rejectRendererCommand(commandId, new Error('Media control backend stopped.'));
    }
    await this.server.stop();
  }

  async updatePlayback(state: ObservedPlaybackState): Promise<void> {
    const identityChanged = this.observed?.videoId !== state.videoId
      || this.observed?.uiLang !== state.uiLang;
    if (identityChanged) this.metadata = null;
    this.observed = state;
    this.publish();
    await this.resolveMetadata(state);
  }

  clearPlayback(): void {
    if (!this.observed) return;
    this.observed = null;
    this.metadata = null;
    this.publish();
  }

  async handleCommand(command: MediaControlCommand): Promise<void> {
    if (command.command === 'get-state') return;
    if (command.command === 'set-discord-enabled') {
      await this.integrations.setDiscordEnabled(command.enabled);
      this.publish();
      return;
    }
    if (command.command === 'set-native-picture-in-picture') {
      await this.integrations.setNativePictureInPictureEnabled(command.enabled);
      this.publish();
      return;
    }
    const renderer = rendererCommand(command);
    if (this.playbackCoordinator) {
      const result = await this.playbackCoordinator.execute(renderer);
      if (!result.ok) throw new Error(result.error || 'Media command failed.');
      return;
    }
    await this.sendRendererCommand(renderer);
  }

  handleRendererCommandResult(result: RendererMediaCommandResult): void {
    const pending = this.pendingRendererCommands.get(result.commandId);
    if (!pending) return;
    this.pendingRendererCommands.delete(result.commandId);
    clearTimeout(pending.timeout);
    if (result.ok) pending.resolve();
    else pending.reject(new Error(result.error || 'Media command failed.'));
  }

  async invalidateMetadata(request: { all?: boolean; videoId?: string }): Promise<void> {
    if (request.all) this.metadataProvider?.invalidateAll();
    else if (request.videoId) this.metadataProvider?.invalidate(request.videoId);
    const current = this.observed;
    if (!current) return;
    if (!request.all && request.videoId && request.videoId !== current.videoId) return;
    this.metadata = null;
    this.publish();
    await this.resolveMetadata(current);
  }

  refreshIntegrations(): void { this.publish(); }

  private publish(): void {
    this.revision += 1;
    this.server.broadcast(this.state);
  }

  private async resolveMetadata(state: ObservedPlaybackState): Promise<void> {
    if (!this.metadataProvider) return;
    const metadata = await this.metadataProvider.resolve({
      videoId: state.videoId,
      url: state.url,
      uiLang: state.uiLang,
      domTitle: state.title,
      domChannel: state.artist,
      channelId: state.channelId,
      channelUrl: state.channelUrl,
    });
    if (this.observed?.videoId !== state.videoId || this.observed.uiLang !== state.uiLang) return;
    if (this.metadata === metadata) return;
    this.metadata = metadata;
    this.publish();
  }

  private sendRendererCommand(command: RendererMediaCommand): Promise<void> {
    const commandId = `renderer-${++this.nextRendererCommandId}`;
    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.rejectRendererCommand(commandId, new Error(`Media command "${command.command}" timed out.`));
      }, RENDERER_COMMAND_TIMEOUT_MS);
      this.pendingRendererCommands.set(commandId, { resolve, reject, timeout });
      try {
        this.ctx.ipc.send('command', { commandId, command });
      } catch (error) {
        this.rejectRendererCommand(
          commandId,
          error instanceof Error ? error : new Error(String(error)),
        );
      }
    });
  }

  private rejectRendererCommand(commandId: string, error: Error): void {
    const pending = this.pendingRendererCommands.get(commandId);
    if (!pending) return;
    this.pendingRendererCommands.delete(commandId);
    clearTimeout(pending.timeout);
    pending.reject(error);
  }
}

export async function setupMediaControlBackend(
  ctx: BackendContext,
  socketPath: string,
  integrations: MediaControlIntegrations,
  metadataProvider?: PlaybackMetadataProvider,
  playbackCoordinator?: PlaybackCoordinatorPort<PlaybackObservation, PlaybackCommand>,
): Promise<void> {
  activeBackend = new MediaControlBackend(
    ctx,
    socketPath,
    integrations,
    metadataProvider,
    playbackCoordinator,
  );
  await activeBackend.start();
}

export function observedPlaybackState(state: PlaybackObservation): ObservedPlaybackState {
  return {
    videoId: state.videoId,
    url: state.url,
    title: state.title,
    artist: state.artist,
    channelId: state.channelId,
    channelUrl: state.channelUrl,
    uiLang: state.uiLang,
    playing: state.playing,
    paused: state.paused,
    ended: state.ended,
    positionSeconds: state.currentTime,
    durationSeconds: Number.isFinite(state.duration) && state.duration > 0 ? state.duration : null,
    isLive: state.isLive,
    loopEnabled: state.loopEnabled,
    canPrevious: state.canPrevious,
    canNext: state.canNext,
    observedAt: state.observedAt,
  };
}

export async function stopMediaControlBackend(): Promise<void> {
  const backend = activeBackend;
  activeBackend = null;
  await backend?.stop();
}

function rendererCommand(command: Exclude<MediaControlCommand, {
  command: 'get-state' | 'set-discord-enabled' | 'set-native-picture-in-picture';
}>): RendererMediaCommand {
  switch (command.command) {
    case 'toggle-playback': return { command: command.command };
    case 'previous': return { command: command.command };
    case 'next': return { command: command.command };
    case 'seek-relative': return { command: command.command, offsetSeconds: command.offsetSeconds };
    case 'set-loop': return { command: command.command, enabled: command.enabled };
  }
}

function playbackState(
  state: ObservedPlaybackState,
  metadata: ResolvedPlaybackMetadata,
): PlaybackState {
  return {
    available: true,
    status: state.ended ? 'ended' : state.playing ? 'playing' : 'paused',
    videoId: state.videoId,
    title: metadata.title,
    artist: metadata.artists,
    artworkUrl: metadata.thumbnailUrl,
    playing: state.playing,
    positionSeconds: state.positionSeconds,
    durationSeconds: state.durationSeconds,
    isLive: state.isLive,
    loopEnabled: state.loopEnabled,
    canPrevious: state.canPrevious,
    canNext: state.canNext,
    metadata: {
      source: metadata.kind === 'db' ? 'server' : 'youtube',
      canonicalTitle: metadata.canonicalTitle,
      artistCredits: metadata.artistCredits,
      channel: metadata.channel,
      videoUrl: metadata.videoUrl,
      originUrl: metadata.originUrl,
    },
  };
}

function unavailablePlayback(): PlaybackState {
  return {
    available: false,
    status: 'unavailable',
    videoId: null,
    title: '',
    artist: '',
    artworkUrl: null,
    playing: false,
    positionSeconds: 0,
    durationSeconds: null,
    isLive: false,
    loopEnabled: false,
    canPrevious: false,
    canNext: false,
    metadata: null,
  };
}

function fallbackMetadata(state: ObservedPlaybackState): ResolvedPlaybackMetadata {
  const externalId = state.channelId;
  return {
    kind: 'fallback',
    title: state.title || 'YouTube',
    canonicalTitle: null,
    artists: state.artist || 'YouTube',
    artistCredits: [],
    channel: {
      externalId,
      name: state.artist || 'YouTube',
      url: state.channelUrl ?? (externalId
        ? `https://www.youtube.com/channel/${encodeURIComponent(externalId)}`
        : null),
    },
    originUrl: null,
    thumbnailUrl: `https://i.ytimg.com/vi/${encodeURIComponent(state.videoId)}/hqdefault.jpg`,
    videoUrl: state.url,
  };
}
