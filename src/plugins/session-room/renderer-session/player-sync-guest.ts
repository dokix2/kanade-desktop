import type { RendererContext } from '../../../types/plugins.js';
import { getPageVideoId } from '../../../lib/youtube-dom/video-id.js';
import {
  getPlaybackStateObserver,
  type PlaybackSnapshot,
} from '../../../lib/playback/playback-state-observer.js';
import type { PlayerState } from '../shared/types.js';
import { computeDrift, expectedHostPosition } from '../shared/player-position.js';
import { DRIFT_CORRECT_THRESHOLD_S } from '../shared/constants.js';
import { observeAdState } from './ad-detector.js';

export function setupGuestPlayerSync(ctx: RendererContext, isHost: () => boolean): () => void {
  let myAdState = false;
  const lifecycle = new AbortController();
  const stopAd = observeAdState((v) => { myAdState = v; });
  const observer = getPlaybackStateObserver();
  let lastHostState: PlayerState | null = null;
  let applyingHostState = false;

  let videoEl: HTMLVideoElement | null = null;
  const rebindVideo = () => {
    const el = observer.activeVideo;
    if (!el || el === videoEl) return;
    videoEl = el;
  };

  const onPlayerState = (event: PlayerState) => {
    if (isHost()) return;
    lastHostState = event;
    if (!videoEl) return;
    // Different video — main process handles via webContents.loadURL; renderer
    // skips until the new page loads and this listener re-fires with a matching
    // URL. Host's IFrame Player API methods are silently absent until polymer
    // boots, so the <video> element is the reliable surface for play/pause/seek.
    if ((observer.current?.videoId ?? getPageVideoId()) !== event.videoId) return;

    applyingHostState = true;
    if (typeof event.loopEnabled === 'boolean') videoEl.loop = event.loopEnabled;
    if (typeof event.playbackRate === 'number' && Number.isFinite(event.playbackRate)) {
      videoEl.playbackRate = event.playbackRate;
    }

    const wasPlaying = !videoEl.paused && !videoEl.ended;
    const stateChanged = wasPlaying !== event.isPlaying;

    if (event.isPlaying) {
      const target = expectedHostPosition(event, Date.now());
      const drift = videoEl.currentTime - target;
      // Apply seek only on real transitions (play↔pause toggle) or when drift
      // exceeds the threshold. Sub-threshold drift would otherwise jitter
      // playback on every host event; the 30s DRIFT_CHECK heartbeat catches
      // anything we let slide here.
      if (stateChanged || Math.abs(drift) > DRIFT_CORRECT_THRESHOLD_S) {
        videoEl.currentTime = target;
      }
      if (!wasPlaying) {
        void videoEl.play().catch(() => {});
      }
    } else {
      const drift = videoEl.currentTime - event.position;
      if (stateChanged || Math.abs(drift) > DRIFT_CORRECT_THRESHOLD_S) {
        videoEl.currentTime = event.position;
      }
      if (wasPlaying) videoEl.pause();
    }
    queueMicrotask(() => { applyingHostState = false; });
  };

  const onDrift = (msg: { videoId: string; position: number; ts: number }) => {
    if (isHost()) return;
    if (myAdState) return;
    if (!videoEl) return;
    if ((observer.current?.videoId ?? getPageVideoId()) !== msg.videoId) return;
    const drift = computeDrift(msg, videoEl.currentTime, Date.now());
    if (Math.abs(drift) > DRIFT_CORRECT_THRESHOLD_S) {
      videoEl.currentTime = msg.position + (Date.now() - msg.ts) / 1000;
    }
  };

  const restoreUnauthorizedDivergence = (snapshot: PlaybackSnapshot | null) => {
    rebindVideo();
    if (isHost() || applyingHostState || !snapshot || !lastHostState) return;
    if (!needsGuestPlaybackCorrection(snapshot, lastHostState, Date.now())) return;
    onPlayerState(lastHostState);
  };
  const unsubscribeObserver = observer.subscribe(restoreUnauthorizedDivergence);

  const disposeIpc = ctx.ipc.on('event', (event) => {
    const e = event as { type: string; payload: unknown };
    if (e.type === 'PLAYER_STATE') onPlayerState(e.payload as PlayerState);
    else if (e.type === 'DRIFT_CHECK') onDrift(e.payload as { videoId: string; position: number; ts: number });
  });

  // After page load / yt-navigate-finish, request the store's lastPlayerState
  // and apply it immediately. Without this, a catch-up PLAYER_STATE that fires
  // during the webContents.loadURL → new page load chain misses the new
  // listener (it landed on the previous page's now-discarded renderer), so the
  // guest stays at position 0 until the next host event or the 30s DRIFT_CHECK
  // heartbeat. expectedHostPosition inside onPlayerState compensates for the
  // store→apply delay using state.ts.
  const applyCurrentState = async () => {
    rebindVideo();
    if (!videoEl) return;
    if (isHost()) return;
    try {
      const s = await ctx.ipc.invoke('getState') as { lastPlayerState: PlayerState | null; isHost: boolean };
      if (s.isHost) return;
      if (s.lastPlayerState) onPlayerState(s.lastPlayerState);
    } catch (e) {
      console.warn('[session-room] guest state catch-up failed', e);
    }
  };
  const onNavigate = () => { void applyCurrentState(); };
  const onLoad = () => { void applyCurrentState(); };
  document.addEventListener('yt-navigate-finish', onNavigate);
  window.addEventListener('load', onLoad);
  void applyCurrentState();

  return () => {
    lifecycle.abort();
    unsubscribeObserver();
    stopAd();
    disposeIpc();
    document.removeEventListener('yt-navigate-finish', onNavigate);
    window.removeEventListener('load', onLoad);
  };
}

export function needsGuestPlaybackCorrection(
  snapshot: Pick<PlaybackSnapshot, 'videoId' | 'playing' | 'currentTime'>,
  host: PlayerState,
  now: number,
): boolean {
  if (snapshot.videoId !== host.videoId) return false;
  if (snapshot.playing !== host.isPlaying) return true;
  const expected = host.isPlaying ? expectedHostPosition(host, now) : host.position;
  return Math.abs(snapshot.currentTime - expected) > DRIFT_CORRECT_THRESHOLD_S;
}
