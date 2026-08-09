// src/plugins/session-room/renderer-session/player-sync-host.ts
import type { RendererContext } from '../../../types/plugins.js';
import { getPageVideoId } from '../../../lib/youtube-dom/video-id.js';
import { waitForElement } from '../../../lib/youtube-dom/wait-for-element.js';
import { observeAdState } from './ad-detector.js';
import { DRIFT_CHECK_INTERVAL_MS } from '../shared/constants.js';

export function setupHostPlayerSync(ctx: RendererContext, isHost: () => boolean): () => void {
  let isAd = false;
  let driftInterval: number | null = null;
  let lastBroadcast = 0;
  const lifecycle = new AbortController();

  const stopAd = observeAdState((v) => {
    isAd = v;
    if (isHost()) broadcast();
  });

  const broadcast = () => {
    if (!isHost()) return;
    if (!videoEl) return;
    const videoId = getPageVideoId();
    if (!videoId) return;
    const isPlaying = !videoEl.paused && !videoEl.ended;
    const position = videoEl.currentTime;
    ctx.ipc.send('player.broadcastState', {
      videoId,
      position,
      isPlaying,
      isAd,
      ts: Date.now(),
    });
    lastBroadcast = Date.now();
  };

  const onPlayerEvent = () => {
    if (!isHost()) return;
    // Throttle bursts
    if (Date.now() - lastBroadcast < 100) return;
    broadcast();
  };

  const onTrackEnded = () => {
    if (!isHost()) return;
    ctx.ipc.send('player.trackEnded', {});
  };

  // Listen on <video> element events
  let videoEl: HTMLVideoElement | null = null;
  let cleanupVideo: (() => void) | null = null;

  const rebindVideo = async () => {
    const el = await waitForElement('video', {
      timeoutMs: 5_000,
      signal: lifecycle.signal,
    });
    if (lifecycle.signal.aborted) return;
    if (!el || el === videoEl) return;
    cleanupVideo?.();
    videoEl = el as HTMLVideoElement;
    const evs: Array<keyof HTMLMediaElementEventMap> = ['play', 'playing', 'pause', 'seeked', 'ended'];
    for (const ev of evs) videoEl.addEventListener(ev, onPlayerEvent);
    videoEl.addEventListener('ended', onTrackEnded);
    cleanupVideo = () => {
      for (const ev of evs) videoEl?.removeEventListener(ev, onPlayerEvent);
      videoEl?.removeEventListener('ended', onTrackEnded);
    };
  };

  const onNavigate = () => { void rebindVideo(); onPlayerEvent(); };
  const onLoad = () => { void rebindVideo(); };
  document.addEventListener('yt-navigate-finish', onNavigate);
  window.addEventListener('load', onLoad);
  void rebindVideo();

  // 30s drift heartbeat
  driftInterval = window.setInterval(() => {
    if (!isHost()) return;
    if (!videoEl) return;
    const videoId = getPageVideoId();
    if (!videoId) return;
    ctx.ipc.send('player.driftCheck', {
      videoId,
      position: videoEl.currentTime,
      ts: Date.now(),
    });
  }, DRIFT_CHECK_INTERVAL_MS);

  return () => {
    lifecycle.abort();
    stopAd();
    cleanupVideo?.();
    document.removeEventListener('yt-navigate-finish', onNavigate);
    window.removeEventListener('load', onLoad);
    if (driftInterval !== null) clearInterval(driftInterval);
  };
}
