import {
  selectActivePlaybackVideo,
  type PlaybackDocument,
} from './active-video.js';

export type PlaybackCommand =
  | Readonly<{ command: 'play' }>
  | Readonly<{ command: 'pause' }>
  | Readonly<{ command: 'stop' }>
  | Readonly<{ command: 'toggle-playback' }>
  | Readonly<{ command: 'previous' }>
  | Readonly<{ command: 'next' }>
  | Readonly<{ command: 'seek-relative'; offsetSeconds: number }>
  | Readonly<{ command: 'seek-to'; positionSeconds: number; fastSeek?: boolean }>
  | Readonly<{ command: 'set-loop'; enabled: boolean }>
  | Readonly<{ command: 'set-playback-rate'; playbackRate: number }>;

export type PlayerDocument = PlaybackDocument & Pick<Document, 'getElementById'>;

export function isPlaybackCommand(value: unknown): value is PlaybackCommand {
  if (!value || typeof value !== 'object') return false;
  const command = value as Record<string, unknown>;
  switch (command.command) {
    case 'play':
    case 'pause':
    case 'stop':
    case 'toggle-playback':
    case 'previous':
    case 'next':
      return true;
    case 'seek-relative':
      return typeof command.offsetSeconds === 'number' && Number.isFinite(command.offsetSeconds);
    case 'seek-to':
      return typeof command.positionSeconds === 'number'
        && Number.isFinite(command.positionSeconds)
        && (command.fastSeek === undefined || typeof command.fastSeek === 'boolean');
    case 'set-loop':
      return typeof command.enabled === 'boolean';
    case 'set-playback-rate':
      return typeof command.playbackRate === 'number'
        && Number.isFinite(command.playbackRate)
        && command.playbackRate >= 0.25
        && command.playbackRate <= 4;
    default:
      return false;
  }
}

type YouTubeMoviePlayer = HTMLElement & {
  previousVideo?: () => void;
  nextVideo?: () => void;
};

/** Consumer-independent control surface for the active YouTube/PiP video. */
export async function applyPlaybackCommand(
  command: PlaybackCommand,
  doc: PlayerDocument = document,
): Promise<boolean> {
  const video = selectActivePlaybackVideo(doc);
  if (!video) return false;

  switch (command.command) {
    case 'play':
      if (video.paused || video.ended) await video.play();
      return true;
    case 'pause':
      if (!video.paused) video.pause();
      return true;
    case 'stop':
      if (!video.paused) video.pause();
      video.currentTime = 0;
      return true;
    case 'toggle-playback':
      if (video.paused || video.ended) await video.play();
      else video.pause();
      return true;
    case 'seek-relative':
      return seekTo(video, video.currentTime + command.offsetSeconds, false);
    case 'seek-to':
      return seekTo(video, command.positionSeconds, command.fastSeek === true);
    case 'set-loop':
      video.loop = command.enabled;
      return true;
    case 'set-playback-rate':
      if (!Number.isFinite(command.playbackRate) || command.playbackRate < 0.25 || command.playbackRate > 4) {
        return false;
      }
      video.playbackRate = command.playbackRate;
      return true;
    case 'previous':
      return invokeNavigation(doc, 'previous');
    case 'next':
      return invokeNavigation(doc, 'next');
  }
}

export function playbackNavigationAvailable(
  direction: 'previous' | 'next',
  doc: PlayerDocument = document,
): boolean {
  const button = doc.querySelector<HTMLElement>(`.ytp-${direction === 'previous' ? 'prev' : 'next'}-button`);
  return button !== null
    && button.getAttribute('aria-disabled') !== 'true'
    && !button.hasAttribute('disabled');
}

function seekTo(video: HTMLVideoElement, requested: number, fast: boolean): boolean {
  if (!Number.isFinite(requested)) return false;
  const duration = Number.isFinite(video.duration) && video.duration >= 0
    ? video.duration
    : Number.POSITIVE_INFINITY;
  const position = Math.max(0, Math.min(duration, requested));
  if (fast && typeof video.fastSeek === 'function') video.fastSeek(position);
  else video.currentTime = position;
  return true;
}

function invokeNavigation(doc: PlayerDocument, direction: 'previous' | 'next'): boolean {
  if (!playbackNavigationAvailable(direction, doc)) return false;
  const player = doc.getElementById('movie_player') as YouTubeMoviePlayer | null;
  const method = direction === 'previous' ? player?.previousVideo : player?.nextVideo;
  if (typeof method === 'function') {
    method.call(player);
    return true;
  }
  const button = doc.querySelector<HTMLElement>(`.ytp-${direction === 'previous' ? 'prev' : 'next'}-button`);
  if (!button) return false;
  button.click();
  return true;
}
