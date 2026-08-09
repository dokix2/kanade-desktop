import {
  isPictureInPicturePlayback,
  isNativePictureInPicturePlayback,
  isYouTubeMiniplayerPlayback,
  selectActivePlaybackVideo,
  type PlaybackDocument,
} from './active-video.js';
import {
  extractPlaybackArtist,
  extractPlaybackTitle,
  getPlaybackVideoId,
} from '../youtube-dom/playback-metadata.js';
import { PLAYBACK_IDENTITY_CHANGED_EVENT } from './playback-identity-bridge.js';

const PROGRESS_EMIT_MIN_MS = 1_000;

export type PlaybackSnapshot = Readonly<{
  videoId: string;
  url: string;
  title: string;
  artist: string;
  paused: boolean;
  playing: boolean;
  ended: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  isLive: boolean;
  loopEnabled: boolean;
  pictureInPicture: boolean;
  nativePictureInPicture: boolean;
  youtubeMiniplayer: boolean;
}>;

export type PlaybackSnapshotFactoryOptions = Readonly<{
  document?: PlaybackDocument;
  pageUrl?: string;
  playerVideoId?: string | null;
  title?: string;
  artist?: string | null;
  isLive?: boolean;
}>;

export function createPlaybackSnapshot(
  video: HTMLVideoElement,
  options: PlaybackSnapshotFactoryOptions = {},
): PlaybackSnapshot | null {
  const doc = options.document ?? document;
  const pageUrl = options.pageUrl ?? window.location.href;
  const playerVideoId = options.playerVideoId === undefined
    ? getPlaybackVideoId()
    : options.playerVideoId;
  const pictureInPicture = isPictureInPicturePlayback(video, doc);
  const nativePictureInPicture = isNativePictureInPicturePlayback(video, doc);
  const youtubeMiniplayer = isYouTubeMiniplayerPlayback(video);
  const pageIdentity = identityFromUrl(pageUrl);
  const videoId = pictureInPicture
    ? playerVideoId ?? pageIdentity.videoId
    : pageIdentity.videoId ?? playerVideoId;
  if (!videoId) return null;

  return {
    videoId,
    url: pictureInPicture
      ? `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
      : pageIdentity.url,
    title: (options.title ?? extractPlaybackTitle()) || 'YouTube',
    artist: options.artist === undefined
      ? extractPlaybackArtist() || 'YouTube'
      : options.artist || 'YouTube',
    paused: video.paused,
    playing: !video.paused && !video.ended,
    ended: video.ended,
    currentTime: finiteOrZero(video.currentTime),
    duration: video.duration,
    playbackRate: finitePositiveOrOne(video.playbackRate),
    isLive: options.isLive ?? Boolean(document.querySelector('.ytp-time-display.ytp-live')),
    loopEnabled: video.loop,
    pictureInPicture,
    nativePictureInPicture,
    youtubeMiniplayer,
  };
}

type PlaybackListener = (snapshot: PlaybackSnapshot | null) => void;

type ObserverEnvironment = Readonly<{
  document: Document;
  window: Window;
  mutationObserver: typeof MutationObserver;
  now: () => number;
  title: () => string;
  artist: () => string | null;
  playerVideoId: () => string | null;
  isLive: () => boolean;
}>;

export class PlaybackStateObserver {
  private readonly listeners = new Set<PlaybackListener>();
  private video: HTMLVideoElement | null = null;
  private currentSnapshot: PlaybackSnapshot | null = null;
  private cleanupVideo: (() => void) | undefined;
  private domObserver: MutationObserver | undefined;
  private loopObserver: MutationObserver | undefined;
  private started = false;
  private selectionQueued = false;
  private lastProgressEmit = 0;
  private identityMayHaveChanged = true;

  constructor(private readonly environment: ObserverEnvironment = defaultEnvironment()) {}

  get current(): PlaybackSnapshot | null { return this.currentSnapshot; }
  get activeVideo(): HTMLVideoElement | null { return this.video; }

  subscribe(listener: PlaybackListener): () => void {
    this.listeners.add(listener);
    if (!this.started) this.start();
    else listener(this.currentSnapshot);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.stop();
    };
  }

  refresh(): void { this.reselectAndEmit(); }

  private start(): void {
    if (this.started) return;
    this.started = true;
    const { document: doc, window: win } = this.environment;
    doc.addEventListener('yt-navigate-finish', this.queueReselect);
    doc.addEventListener('yt-page-data-updated', this.queueReselect);
    doc.addEventListener(PLAYBACK_IDENTITY_CHANGED_EVENT, this.emitMediaIdentityChange);
    win.addEventListener('load', this.queueReselect);
    const root = doc.documentElement ?? doc.body;
    if (root) {
      const observer = new this.environment.mutationObserver(this.handleDomMutations);
      observer.observe(root, { childList: true, subtree: true });
      this.domObserver = observer;
    }
    this.reselectAndEmit();
  }

  private stop(): void {
    if (!this.started) return;
    const { document: doc, window: win } = this.environment;
    doc.removeEventListener('yt-navigate-finish', this.queueReselect);
    doc.removeEventListener('yt-page-data-updated', this.queueReselect);
    doc.removeEventListener(PLAYBACK_IDENTITY_CHANGED_EVENT, this.emitMediaIdentityChange);
    win.removeEventListener('load', this.queueReselect);
    this.domObserver?.disconnect();
    this.domObserver = undefined;
    this.unbindVideo();
    this.video = null;
    this.currentSnapshot = null;
    this.started = false;
  }

  private readonly queueReselect = (): void => {
    if (this.selectionQueued) return;
    this.selectionQueued = true;
    queueMicrotask(() => {
      this.selectionQueued = false;
      if (this.started) this.reselectAndEmit();
    });
  };

  private readonly emitImmediate = (): void => this.reselectAndEmit();

  private readonly emitMediaIdentityChange = (): void => {
    this.identityMayHaveChanged = true;
    this.reselectAndEmit();
  };

  private readonly handleDomMutations: MutationCallback = (records): void => {
    if (records.some(mutationMayAffectPlaybackVideo)) this.queueReselect();
  };

  private readonly emitProgress = (): void => {
    const now = this.environment.now();
    if (now - this.lastProgressEmit < PROGRESS_EMIT_MIN_MS) return;
    this.lastProgressEmit = now;
    this.reselectAndEmit();
  };

  private reselectAndEmit(): void {
    const next = selectActivePlaybackVideo(this.environment.document);
    if (next !== this.video) {
      this.unbindVideo();
      this.video = next;
      this.identityMayHaveChanged = true;
      if (next) this.bindVideo(next);
    }
    this.emitSnapshot(next);
  }

  private bindVideo(video: HTMLVideoElement): void {
    const immediateEvents = [
      'play',
      'playing',
      'pause',
      'seeked',
      'durationchange',
      'ratechange',
      'ended',
    ] as const;
    const identityEvents = ['loadstart', 'loadedmetadata', 'loadeddata'] as const;
    for (const event of immediateEvents) video.addEventListener(event, this.emitImmediate);
    for (const event of identityEvents) video.addEventListener(event, this.emitMediaIdentityChange);
    video.addEventListener('timeupdate', this.emitProgress);
    video.addEventListener('enterpictureinpicture', this.queueReselect);
    video.addEventListener('leavepictureinpicture', this.queueReselect);
    const loopObserver = new this.environment.mutationObserver(this.emitImmediate);
    loopObserver.observe(video, { attributes: true, attributeFilter: ['loop'] });
    const youtubePlayer = video.closest?.('#movie_player');
    if (youtubePlayer) {
      // YouTube can enter/leave its miniplayer by toggling this class without
      // moving the video node or emitting a media event. Watching the player
      // itself keeps presentation state current without observing every class
      // mutation across the whole page.
      loopObserver.observe(youtubePlayer, { attributes: true, attributeFilter: ['class'] });
    }
    this.loopObserver = loopObserver;
    this.cleanupVideo = () => {
      for (const event of immediateEvents) video.removeEventListener(event, this.emitImmediate);
      for (const event of identityEvents) video.removeEventListener(event, this.emitMediaIdentityChange);
      video.removeEventListener('timeupdate', this.emitProgress);
      video.removeEventListener('enterpictureinpicture', this.queueReselect);
      video.removeEventListener('leavepictureinpicture', this.queueReselect);
    };
  }

  private unbindVideo(): void {
    this.cleanupVideo?.();
    this.cleanupVideo = undefined;
    this.loopObserver?.disconnect();
    this.loopObserver = undefined;
  }

  private emitSnapshot(video: HTMLVideoElement | null): void {
    const observedPlayerVideoId = video ? this.environment.playerVideoId() : null;
    const pageVideoId = identityFromUrl(this.environment.window.location.href).videoId;
    const sameVideoStillPlayingWithoutRouteIdentity = video !== null
      && !video.paused
      && !video.ended
      && observedPlayerVideoId === null
      && pageVideoId === null;
    const preservePresentationIdentity = video !== null
      && this.currentSnapshot !== null
      && !this.identityMayHaveChanged
      && (
        this.environment.document.pictureInPictureElement === video
        || isYouTubeMiniplayerPlayback(video)
        || sameVideoStillPlayingWithoutRouteIdentity
      );
    const candidate = video
      ? createPlaybackSnapshot(video, {
          document: this.environment.document,
          pageUrl: this.environment.window.location.href,
          playerVideoId: observedPlayerVideoId
            ?? (preservePresentationIdentity ? this.currentSnapshot!.videoId : null),
          title: this.environment.title(),
          artist: this.environment.artist(),
          isLive: this.environment.isLive(),
        })
      : null;
    const snapshot = candidate && preservePresentationIdentity
      ? {
          ...candidate,
          videoId: this.currentSnapshot!.videoId,
          url: this.currentSnapshot!.url,
          title: this.currentSnapshot!.title,
          artist: this.currentSnapshot!.artist,
        }
      : candidate;
    this.identityMayHaveChanged = false;
    if (sameSnapshot(this.currentSnapshot, snapshot)) return;
    this.currentSnapshot = snapshot;
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (error) {
        console.warn('[playback-state-observer] subscriber failed', error);
      }
    }
  }
}

let sharedObserver: PlaybackStateObserver | undefined;

export function getPlaybackStateObserver(): PlaybackStateObserver {
  sharedObserver ??= new PlaybackStateObserver();
  return sharedObserver;
}

function defaultEnvironment(): ObserverEnvironment {
  return {
    document,
    window,
    mutationObserver: MutationObserver,
    now: Date.now,
    title: extractPlaybackTitle,
    artist: extractPlaybackArtist,
    playerVideoId: getPlaybackVideoId,
    isLive: () => Boolean(document.querySelector('.ytp-time-display.ytp-live')),
  };
}

function identityFromUrl(input: string): { videoId: string | null; url: string } {
  try {
    const url = new URL(input);
    const queryId = url.searchParams.get('v');
    const shorts = url.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]+)/);
    return { videoId: queryId ?? shorts?.[1] ?? null, url: url.href };
  } catch {
    return { videoId: null, url: input };
  }
}

function finiteOrZero(value: number): number {
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function finitePositiveOrOne(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 1;
}

function sameSnapshot(left: PlaybackSnapshot | null, right: PlaybackSnapshot | null): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return left.videoId === right.videoId
    && left.url === right.url
    && left.title === right.title
    && left.artist === right.artist
    && left.paused === right.paused
    && left.playing === right.playing
    && left.ended === right.ended
    && Object.is(left.currentTime, right.currentTime)
    && Object.is(left.duration, right.duration)
    && Object.is(left.playbackRate, right.playbackRate)
    && left.isLive === right.isLive
    && left.loopEnabled === right.loopEnabled
    && left.pictureInPicture === right.pictureInPicture
    && left.nativePictureInPicture === right.nativePictureInPicture
    && left.youtubeMiniplayer === right.youtubeMiniplayer;
}

function mutationMayAffectPlaybackVideo(record: MutationRecord): boolean {
  for (const node of [...record.addedNodes, ...record.removedNodes]) {
    if (node.nodeType !== 1) continue;
    const element = node as Element;
    if (element.matches('video, #movie_player, ytd-miniplayer')) return true;
    if (element.querySelector('video, #movie_player, ytd-miniplayer')) return true;
  }
  return false;
}
