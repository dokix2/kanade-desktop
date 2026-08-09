import type { ResolvedPlaybackMetadata } from '../../lib/playback/playback-metadata-resolver.js';
import type { PlaybackSnapshot } from '../../lib/playback/playback-state-observer.js';
import type { PlaybackCommand } from '../../lib/playback/player-control.js';

const DEFAULT_SEEK_SECONDS = 10;
const ACTIONS: readonly MediaSessionAction[] = [
  'play',
  'pause',
  'stop',
  'previoustrack',
  'nexttrack',
  'seekbackward',
  'seekforward',
  'seekto',
];

export interface MediaSessionAdapter {
  metadata: MediaMetadata | null;
  playbackState: MediaSessionPlaybackState;
  setActionHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null): void;
  setPositionState(state?: MediaPositionState): void;
}

type ApplyCommand = (command: PlaybackCommand) => Promise<boolean>;
type MetadataFactory = (init: MediaMetadataInit) => MediaMetadata;

/** Bridges the shared player state to Chromium's native macOS media session. */
export class SystemMediaSessionController {
  private started = false;

  constructor(
    private readonly session: MediaSessionAdapter,
    private readonly applyCommand: ApplyCommand,
    private readonly createMetadata: MetadataFactory,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    this.installHandlers();
  }

  update(
    snapshot: PlaybackSnapshot | null,
    metadata: ResolvedPlaybackMetadata | null,
  ): void {
    if (!this.started) return;
    // YouTube may replace Media Session handlers during navigation. Reasserting
    // them on the canonical observer update keeps Kanade's controls authoritative.
    this.installHandlers();
    if (!snapshot || snapshot.ended) {
      this.clearPresentation();
      return;
    }

    const artworkUrl = metadata?.thumbnailUrl
      ?? `https://i.ytimg.com/vi/${encodeURIComponent(snapshot.videoId)}/hqdefault.jpg`;
    this.session.metadata = this.createMetadata({
      title: metadata?.title || snapshot.title || 'YouTube',
      artist: metadata?.artists || snapshot.artist || 'YouTube',
      album: metadata?.channel.name || snapshot.artist || 'YouTube',
      artwork: artworkUrl ? [{ src: artworkUrl }] : [],
    });
    this.session.playbackState = snapshot.playing ? 'playing' : 'paused';
    this.updatePosition(snapshot);
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    for (const action of ACTIONS) this.trySetHandler(action, null);
    this.clearPresentation();
  }

  private installHandlers(): void {
    this.trySetHandler('play', () => this.execute({ command: 'play' }));
    this.trySetHandler('pause', () => this.execute({ command: 'pause' }));
    this.trySetHandler('stop', () => this.execute({ command: 'stop' }));
    this.trySetHandler('previoustrack', () => this.execute({ command: 'previous' }));
    this.trySetHandler('nexttrack', () => this.execute({ command: 'next' }));
    this.trySetHandler('seekbackward', (details) => this.execute({
      command: 'seek-relative',
      offsetSeconds: -validSeekOffset(details.seekOffset),
    }));
    this.trySetHandler('seekforward', (details) => this.execute({
      command: 'seek-relative',
      offsetSeconds: validSeekOffset(details.seekOffset),
    }));
    this.trySetHandler('seekto', (details) => {
      if (!Number.isFinite(details.seekTime)) return;
      this.execute({
        command: 'seek-to',
        positionSeconds: details.seekTime!,
        fastSeek: details.fastSeek === true,
      });
    });
  }

  private execute(command: PlaybackCommand): void {
    void this.applyCommand(command).catch((error) => {
      console.warn('[system-media-session] command failed', error);
    });
  }

  private updatePosition(snapshot: PlaybackSnapshot): void {
    if (snapshot.isLive || !Number.isFinite(snapshot.duration) || snapshot.duration <= 0) {
      this.trySetPosition();
      return;
    }
    const duration = snapshot.duration;
    const position = Math.max(0, Math.min(duration, snapshot.currentTime));
    const playbackRate = Number.isFinite(snapshot.playbackRate) && snapshot.playbackRate > 0
      ? snapshot.playbackRate
      : 1;
    this.trySetPosition({ duration, position, playbackRate });
  }

  private clearPresentation(): void {
    this.session.metadata = null;
    this.session.playbackState = 'none';
    this.trySetPosition();
  }

  private trySetHandler(
    action: MediaSessionAction,
    handler: MediaSessionActionHandler | null,
  ): void {
    try {
      this.session.setActionHandler(action, handler);
    } catch {
      // Chromium builds may expose the API while omitting an individual action.
    }
  }

  private trySetPosition(state?: MediaPositionState): void {
    try {
      this.session.setPositionState(state);
    } catch (error) {
      console.warn('[system-media-session] position update failed', error);
    }
  }
}

function validSeekOffset(offset: number | null | undefined): number {
  return Number.isFinite(offset) && offset! > 0 ? offset! : DEFAULT_SEEK_SECONDS;
}
