/**
 * @vitest-environment jsdom
 * @vitest-environment-options {"url":"https://www.youtube.com/"}
 */
import { describe, expect, it, vi } from 'vitest';

import {
  createPlaybackSnapshot,
  PlaybackStateObserver,
  type PlaybackSnapshot,
} from './playback-state-observer.js';

describe('PlaybackStateObserver', () => {
  it('uses player identity and a canonical watch URL while native PiP is active', () => {
    document.body.innerHTML = '<video id="pip"></video>';
    const video = document.querySelector('#pip') as HTMLVideoElement;
    setVideo(video, { paused: false, ended: false, currentTime: 12, duration: 60, loop: false });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: video,
      configurable: true,
    });

    const snapshot = createPlaybackSnapshot(video, {
      document,
      pageUrl: 'https://www.youtube.com/watch?v=new-page',
      playerVideoId: 'pip-song',
      title: 'PiP Song',
      artist: 'PiP Artist',
      isLive: false,
    });

    expect(snapshot).toMatchObject({
      videoId: 'pip-song',
      url: 'https://www.youtube.com/watch?v=pip-song',
      pictureInPicture: true,
      nativePictureInPicture: true,
      youtubeMiniplayer: false,
      playing: true,
    });
  });

  it('keeps URL identity as primary on an ordinary watch page', () => {
    document.body.innerHTML = '<div id="movie_player"><video class="html5-main-video"></video></div>';
    const video = document.querySelector('video') as HTMLVideoElement;
    setVideo(video, { paused: true, ended: false, currentTime: 3, duration: 20, loop: false });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: null,
      configurable: true,
    });

    expect(createPlaybackSnapshot(video, {
      document,
      pageUrl: 'https://www.youtube.com/watch?v=url-song&list=mix',
      playerVideoId: 'settling-player-song',
      title: 'Song',
      artist: 'Artist',
      isLive: false,
    })?.videoId).toBe('url-song');
  });

  it('delivers one canonical snapshot object to every subscriber', () => {
    document.body.innerHTML = '<div id="movie_player"><video class="html5-main-video"></video></div>';
    const video = document.querySelector('video') as HTMLVideoElement;
    setVideo(video, {
      paused: false,
      ended: false,
      currentTime: 7,
      duration: 100,
      loop: true,
      readyState: 4,
    });
    window.history.replaceState({}, '', '/watch?v=shared-song');
    const observer = new PlaybackStateObserver({
      document,
      window,
      mutationObserver: MutationObserver,
      now: () => 1_000,
      title: () => 'Shared Song',
      artist: () => 'Shared Artist',
      playerVideoId: () => 'shared-song',
      isLive: () => false,
    });
    const first: Array<PlaybackSnapshot | null> = [];
    const second: Array<PlaybackSnapshot | null> = [];
    const unsubscribeFirst = observer.subscribe((state) => first.push(state));
    const unsubscribeSecond = observer.subscribe((state) => second.push(state));

    expect(first.at(-1)).toBe(second.at(-1));
    expect(first.at(-1)).toMatchObject({
      videoId: 'shared-song',
      currentTime: 7,
      loopEnabled: true,
    });
    unsubscribeFirst();
    unsubscribeSecond();
  });

  it('keeps native PiP identity while only the page behind it navigates', async () => {
    document.body.innerHTML = '<video id="pip"></video>';
    const video = document.querySelector('#pip') as HTMLVideoElement;
    setVideo(video, {
      paused: false,
      ended: false,
      currentTime: 20,
      duration: 100,
      loop: false,
      readyState: 4,
    });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: video,
      configurable: true,
    });
    window.history.replaceState({}, '', '/watch?v=pip-song');
    let playerVideoId = 'pip-song';
    let title = 'PiP Song';
    const observer = new PlaybackStateObserver({
      document,
      window,
      mutationObserver: MutationObserver,
      now: () => 1_000,
      title: () => title,
      artist: () => 'Artist',
      playerVideoId: () => playerVideoId,
      isLive: () => false,
    });
    const snapshots: Array<PlaybackSnapshot | null> = [];
    const unsubscribe = observer.subscribe((state) => snapshots.push(state));

    window.history.replaceState({}, '', '/watch?v=page-behind-pip');
    playerVideoId = 'page-behind-pip';
    title = 'Page Behind PiP';
    document.dispatchEvent(new Event('yt-navigate-finish'));
    await Promise.resolve();

    expect(snapshots.at(-1)).toMatchObject({
      videoId: 'pip-song',
      title: 'PiP Song',
    });

    video.dispatchEvent(new Event('loadedmetadata'));
    expect(snapshots.at(-1)).toMatchObject({
      videoId: 'page-behind-pip',
      title: 'Page Behind PiP',
    });
    unsubscribe();
  });

  it('keeps the current identity when the same video moves into the YouTube miniplayer', async () => {
    document.body.innerHTML = '<div id="movie_player"><video class="html5-main-video"></video></div>';
    const player = document.querySelector('#movie_player') as HTMLElement;
    const video = document.querySelector('video') as HTMLVideoElement;
    setVideo(video, {
      paused: false,
      ended: false,
      currentTime: 25,
      duration: 100,
      loop: false,
      readyState: 4,
    });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: null,
      configurable: true,
    });
    window.history.replaceState({}, '', '/watch?v=miniplayer-song');
    let playerVideoId: string | null = 'miniplayer-song';
    let title = 'Miniplayer Song';
    let artist: string | null = 'Miniplayer Artist';
    const observer = new PlaybackStateObserver({
      document,
      window,
      mutationObserver: MutationObserver,
      now: () => 1_000,
      title: () => title,
      artist: () => artist,
      playerVideoId: () => playerVideoId,
      isLive: () => false,
    });
    const snapshots: Array<PlaybackSnapshot | null> = [];
    const unsubscribe = observer.subscribe((state) => snapshots.push(state));

    window.history.replaceState({}, '', '/');
    playerVideoId = null;
    title = 'YouTube';
    artist = null;
    document.dispatchEvent(new Event('yt-navigate-finish'));
    await Promise.resolve();

    expect(snapshots.at(-1)).toMatchObject({
      videoId: 'miniplayer-song',
      title: 'Miniplayer Song',
      playing: true,
    });

    const miniplayer = document.createElement('ytd-miniplayer');
    document.body.append(miniplayer);
    miniplayer.append(player);
    player.classList.add('ytp-player-minimized');
    await vi.waitFor(() => expect(snapshots.at(-1)?.youtubeMiniplayer).toBe(true));

    expect(snapshots.at(-1)).toMatchObject({
      videoId: 'miniplayer-song',
      url: 'https://www.youtube.com/watch?v=miniplayer-song',
      title: 'Miniplayer Song',
      artist: 'Miniplayer Artist',
      playing: true,
      youtubeMiniplayer: true,
      nativePictureInPicture: false,
    });
    expect(snapshots).not.toContain(null);
    unsubscribe();
  });

  it('publishes leaving the YouTube miniplayer when only the player class changes', async () => {
    document.body.innerHTML = '<div id="movie_player" class="ytp-player-minimized"><video class="html5-main-video"></video></div>';
    const player = document.querySelector('#movie_player') as HTMLElement;
    const video = document.querySelector('video') as HTMLVideoElement;
    setVideo(video, {
      paused: true,
      ended: false,
      currentTime: 25,
      duration: 100,
      loop: false,
      readyState: 4,
    });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: null,
      configurable: true,
    });
    window.history.replaceState({}, '', '/watch?v=miniplayer-song');
    const observer = new PlaybackStateObserver({
      document,
      window,
      mutationObserver: MutationObserver,
      now: () => 1_000,
      title: () => 'Miniplayer Song',
      artist: () => 'Miniplayer Artist',
      playerVideoId: () => 'miniplayer-song',
      isLive: () => false,
    });
    const snapshots: Array<PlaybackSnapshot | null> = [];
    const unsubscribe = observer.subscribe((state) => snapshots.push(state));

    expect(snapshots.at(-1)?.youtubeMiniplayer).toBe(true);

    player.classList.remove('ytp-player-minimized');

    await vi.waitFor(() => expect(snapshots.at(-1)?.youtubeMiniplayer).toBe(false));
    unsubscribe();
  });

  it('clears stale playback after leaving a watch page without a miniplayer', async () => {
    document.body.innerHTML = '<div id="movie_player"><video class="html5-main-video"></video></div>';
    const video = document.querySelector('video') as HTMLVideoElement;
    setVideo(video, {
      paused: true,
      ended: false,
      currentTime: 30,
      duration: 100,
      loop: false,
      readyState: 4,
    });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: null,
      configurable: true,
    });
    window.history.replaceState({}, '', '/watch?v=old-song');
    const observer = new PlaybackStateObserver({
      document,
      window,
      mutationObserver: MutationObserver,
      now: () => 1_000,
      title: () => 'Old Song',
      artist: () => 'Old Artist',
      playerVideoId: () => 'old-song',
      isLive: () => false,
    });
    const snapshots: Array<PlaybackSnapshot | null> = [];
    const unsubscribe = observer.subscribe((state) => snapshots.push(state));
    expect(snapshots.at(-1)?.videoId).toBe('old-song');

    window.history.replaceState({}, '', '/');
    document.dispatchEvent(new Event('yt-navigate-finish'));
    await Promise.resolve();

    expect(snapshots.at(-1)).toBeNull();
    unsubscribe();
  });
});

function setVideo(video: HTMLVideoElement, values: Partial<HTMLVideoElement>): void {
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(video, key, { value, configurable: true });
  }
}
