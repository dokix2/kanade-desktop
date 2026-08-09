import {
  PLAYBACK_END_GRACE_MS,
  PROGRESS_THROTTLE_MS,
  TimerKey,
} from './constants.js';
import { buildActivity } from './activity-builder.js';
import { resolveSongInfo } from './song-info-resolver.js';
import type { PlaybackMetadataProvider } from '../../lib/playback/playback-metadata-service.js';
import { isSeek } from './utils.js';
import type { DiscordService } from './discord-service.js';
import type { TimerManager } from './timer-manager.js';
import type {
  PlayerStateUpdate,
  PresenceConfig,
  ResolvedSongInfo,
  SongInfo,
} from './types.js';

const MAX_CACHE = 50;

/**
 * In a YouTube Mix, the DOM/player API sometimes pre-populates the next queued
 * item's metadata, so the snapshot captured right after videoChanged often
 * holds stale / mismatched titles. Waiting ~1.5s lets the player settle, so
 * the snapshot then reflects the actually-playing video's real metadata.
 */
const RESOLVE_SETTLE_DELAY_MS = 1500;
const PLAYBACK_END_TOLERANCE_SECONDS = 0.25;

export class PresenceController {
  private currentVideoId: string | null = null;
  private cache = new Map<string, ResolvedSongInfo>();
  private lastSongInfo: SongInfo | null = null;
  private lastProgressUpdate = 0;
  private lastSnapshot: PlayerStateUpdate | null = null;
  private pendingResolveTimer: NodeJS.Timeout | null = null;

  constructor(
    private discord: DiscordService,
    private timerManager: TimerManager,
    private getApiBase: () => string,
    private getConfig: () => PresenceConfig,
    private metadataProvider?: PlaybackMetadataProvider,
  ) {}

  async onPlayerStateUpdate(snapshot: PlayerStateUpdate): Promise<void> {
    if (isPlaybackComplete(snapshot)) {
      this.onClearPlayer();
      return;
    }

    const newVideoId = snapshot.videoId;
    const videoChanged = newVideoId !== this.currentVideoId;
    this.lastSnapshot = snapshot;

    if (videoChanged) {
      this.clearActivityTimers();
      this.currentVideoId = newVideoId;
      if (this.pendingResolveTimer) clearTimeout(this.pendingResolveTimer);
      if (this.cache.has(newVideoId)) {
        const cached = this.cache.get(newVideoId)!;
        const song = mergeSongInfo(cached, snapshot);
        this.dispatchUpdate(song, true);
      } else {
        this.pendingResolveTimer = setTimeout(() => {
          void this.resolvePending(newVideoId);
        }, RESOLVE_SETTLE_DELAY_MS);
      }
      return;
    }

    // Same videoId — progress / pause / seek updates.
    const resolved = this.cache.get(newVideoId);
    if (!resolved) return; // still waiting for initial resolve

    const song = mergeSongInfo(resolved, snapshot);
    this.dispatchUpdate(song, false);
  }

  onClearPlayer(): void {
    this.currentVideoId = null;
    this.lastSongInfo = null;
    this.lastSnapshot = null;
    if (this.pendingResolveTimer) {
      clearTimeout(this.pendingResolveTimer);
      this.pendingResolveTimer = null;
    }
    this.clearActivityTimers();
    this.discord.clearActivity();
  }

  /**
   * Drop the cached resolution for `videoId`. If it's the currently-playing
   * video, immediately re-fetch from the server so the activity reflects the
   * fresh DB state (e.g. after admin-video registers the video). Without this,
   * the controller would keep emitting the stale fallback result until the
   * user navigates to a different video.
   */
  invalidate(videoId: string): void {
    this.metadataProvider?.invalidate(videoId);
    this.cache.delete(videoId);
    if (videoId === this.currentVideoId) {
      if (this.pendingResolveTimer) {
        clearTimeout(this.pendingResolveTimer);
        this.pendingResolveTimer = null;
      }
      void this.resolvePending(videoId);
    }
  }

  /**
   * Wipe the entire cache and immediately re-resolve the current video.
   * Used when the app locale changes — every cached entry was resolved against
   * the previous uiLang and would otherwise stay stale until each video is
   * revisited. No settle delay because this is user-initiated, not a Mix
   * transition where the snapshot might still be mid-flight.
   *
   * Caller (renderer's `i18n:locale-changed`) must dispatch a fresh
   * `update-player-state` BEFORE sending invalidate-all-presence so that
   * `resolvePending` reads `lastSnapshot` with the new uiLang.
   */
  invalidateAll(): void {
    this.metadataProvider?.invalidateAll();
    this.cache.clear();
    if (this.currentVideoId) {
      if (this.pendingResolveTimer) {
        clearTimeout(this.pendingResolveTimer);
        this.pendingResolveTimer = null;
      }
      void this.resolvePending(this.currentVideoId);
    }
  }

  private async resolvePending(videoId: string): Promise<void> {
    this.pendingResolveTimer = null;
    if (videoId !== this.currentVideoId) return;
    const snapshot = this.lastSnapshot;
    if (!snapshot) return;

    const cfg = this.getConfig();
    const resolved = this.metadataProvider
      ? await this.metadataProvider.resolve(snapshot)
      : await resolveSongInfo(snapshot, this.getApiBase(), cfg.titleLanguage);
    if (videoId !== this.currentVideoId) return;

    this.addToCache(videoId, resolved);
    // Use the freshest snapshot in case a newer dispatch arrived during fetch.
    const merged = this.lastSnapshot ?? snapshot;
    const song = mergeSongInfo(resolved, merged);
    this.dispatchUpdate(song, true);
  }

  private dispatchUpdate(song: SongInfo, videoChanged: boolean): void {
    const prev = this.lastSongInfo;
    const pauseChanged = prev !== null && prev.isPaused !== song.isPaused;
    const seeked =
      prev !== null &&
      !videoChanged &&
      isSeek(prev.elapsedSeconds, song.elapsedSeconds);
    // Fallback titles refresh from live DOM — push immediately when they change
    // instead of waiting out the 15s progress throttle.
    const metaChanged =
      prev !== null &&
      !videoChanged &&
      (prev.title !== song.title || prev.artists !== song.artists);

    const trigger = videoChanged || pauseChanged || seeked || metaChanged;
    const now = Date.now();

    if (trigger || now - this.lastProgressUpdate > PROGRESS_THROTTLE_MS) {
      this.discord.setActivity(buildActivity(song));
      this.lastProgressUpdate = now;
    }
    this.lastSongInfo = song;
    this.scheduleActivityExpiry(song);
  }

  private scheduleActivityExpiry(song: SongInfo): void {
    this.clearActivityTimers();
    const cfg = this.getConfig();
    if (song.isPaused) {
      if (cfg.activityTimeoutMinutes <= 0) return;
      this.timerManager.set(
        TimerKey.ClearActivity,
        () => this.discord.clearActivity(),
        cfg.activityTimeoutMinutes * 60 * 1000,
      );
      return;
    }
    if (
      song.isLive
      || !Number.isFinite(song.durationSeconds)
      || song.durationSeconds <= 0
    ) return;

    const remainingSeconds = Math.max(0, song.durationSeconds - song.elapsedSeconds);
    const videoId = song.videoId;
    this.timerManager.set(
      TimerKey.PlaybackEnd,
      () => {
        const latest = this.lastSongInfo;
        if (
          this.currentVideoId !== videoId
          || !latest
          || latest.videoId !== videoId
          || latest.isPaused
          || latest.isLive
        ) return;
        const latestRemaining = latest.durationSeconds - latest.elapsedSeconds;
        if (latestRemaining <= PLAYBACK_END_GRACE_MS / 1000) {
          this.discord.clearActivity();
        }
      },
      remainingSeconds * 1_000 + PLAYBACK_END_GRACE_MS,
    );
  }

  private clearActivityTimers(): void {
    this.timerManager.clear(TimerKey.ClearActivity);
    this.timerManager.clear(TimerKey.PlaybackEnd);
  }

  private addToCache(videoId: string, info: ResolvedSongInfo): void {
    if (this.cache.size >= MAX_CACHE) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) this.cache.delete(firstKey);
    }
    this.cache.set(videoId, info);
  }
}

export function isPlaybackComplete(snapshot: PlayerStateUpdate): boolean {
  if (snapshot.ended) return true;
  if (
    snapshot.isLive
    || !Number.isFinite(snapshot.duration)
    || snapshot.duration <= 0
    || !Number.isFinite(snapshot.currentTime)
  ) return false;
  return snapshot.currentTime >= snapshot.duration - PLAYBACK_END_TOLERANCE_SECONDS;
}

function mergeSongInfo(
  resolved: ResolvedSongInfo,
  snapshot: PlayerStateUpdate,
): SongInfo {
  // DB result keeps the server-resolved title/artists. Fallback has DOM as its
  // only source, so we keep re-deriving from the freshest snapshot — otherwise
  // a stale domTitle captured during a Mix transition gets cached forever and
  // never recovers even after the player settles.
  const isFallback = resolved.kind === 'fallback';
  return {
    title: isFallback ? (snapshot.domTitle || 'YouTube') : resolved.title,
    artists: isFallback ? (snapshot.domChannel || 'YouTube') : resolved.artists,
    originUrl: resolved.originUrl,
    thumbnailUrl: resolved.thumbnailUrl,
    videoUrl: resolved.videoUrl,
    videoId: snapshot.videoId,
    isPaused: snapshot.paused,
    elapsedSeconds: snapshot.currentTime,
    durationSeconds: snapshot.duration,
    isLive: snapshot.isLive,
    isFallback,
  };
}
