import { describe, expect, it, vi } from 'vitest';

import { applyMediaCommand, mediaNavigationAvailable } from './player-control.js';

describe('media player control', () => {
  it('toggles playback and seeks within media bounds', async () => {
    const video = fakeVideo({ paused: true, currentTime: 5, duration: 100 });
    const doc = fakeDocument(video);
    await expect(applyMediaCommand({ command: 'toggle-playback' }, doc)).resolves.toBe(true);
    expect(video.play).toHaveBeenCalledOnce();

    await applyMediaCommand({ command: 'seek-relative', offsetSeconds: -10 }, doc);
    expect(video.currentTime).toBe(0);
    video.currentTime = 95;
    await applyMediaCommand({ command: 'seek-relative', offsetSeconds: 10 }, doc);
    expect(video.currentTime).toBe(100);
  });

  it('applies explicit system playback commands without toggling accidentally', async () => {
    const video = fakeVideo({ paused: true, currentTime: 30, duration: 100 });
    const doc = fakeDocument(video);

    await expect(applyMediaCommand({ command: 'play' }, doc)).resolves.toBe(true);
    expect(video.play).toHaveBeenCalledOnce();

    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    await expect(applyMediaCommand({ command: 'pause' }, doc)).resolves.toBe(true);
    expect(video.pause).toHaveBeenCalledOnce();

    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    video.currentTime = 30;
    await expect(applyMediaCommand({ command: 'stop' }, doc)).resolves.toBe(true);
    expect(video.pause).toHaveBeenCalledTimes(2);
    expect(video.currentTime).toBe(0);
  });

  it('supports absolute and fast seeking for the system timeline', async () => {
    const fastSeek = vi.fn();
    const video = fakeVideo({ currentTime: 5, duration: 100, fastSeek });
    const doc = fakeDocument(video);

    await expect(applyMediaCommand({
      command: 'seek-to',
      positionSeconds: 200,
    }, doc)).resolves.toBe(true);
    expect(video.currentTime).toBe(100);

    await expect(applyMediaCommand({
      command: 'seek-to',
      positionSeconds: 42,
      fastSeek: true,
    }, doc)).resolves.toBe(true);
    expect(fastSeek).toHaveBeenCalledWith(42);
  });

  it('sets shared playback properties and invokes available YouTube navigation', async () => {
    const video = fakeVideo({ paused: false });
    const previousVideo = vi.fn();
    const nextVideo = vi.fn();
    const doc = fakeDocument(video, {
      previousButton: fakeButton(false),
      nextButton: fakeButton(false),
      player: { previousVideo, nextVideo },
    });

    await applyMediaCommand({ command: 'set-loop', enabled: true }, doc);
    expect(video.loop).toBe(true);
    await applyMediaCommand({ command: 'set-playback-rate', playbackRate: 1.5 }, doc);
    expect(video.playbackRate).toBe(1.5);
    await expect(applyMediaCommand({ command: 'previous' }, doc)).resolves.toBe(true);
    await expect(applyMediaCommand({ command: 'next' }, doc)).resolves.toBe(true);
    expect(previousVideo).toHaveBeenCalledOnce();
    expect(nextVideo).toHaveBeenCalledOnce();
  });

  it('reports and rejects unavailable navigation', async () => {
    const video = fakeVideo({});
    const previousButton = fakeButton(true);
    const doc = fakeDocument(video, { previousButton });
    expect(mediaNavigationAvailable('previous', doc)).toBe(false);
    await expect(applyMediaCommand({ command: 'previous' }, doc)).resolves.toBe(false);
  });

  it('controls the YouTube main player instead of a playing inline preview', async () => {
    const preview = fakeVideo({ paused: false });
    const main = fakeVideo({ paused: true });
    const doc = fakeDocument(main, { videos: [preview, main], mainVideos: [main] });

    await expect(applyMediaCommand({ command: 'toggle-playback' }, doc)).resolves.toBe(true);

    expect(main.play).toHaveBeenCalledOnce();
    expect(preview.pause).not.toHaveBeenCalled();
  });

  it('controls the native Picture-in-Picture video after page navigation', async () => {
    const pageVideo = fakeVideo({ paused: true });
    const pipVideo = fakeVideo({ paused: false });
    const doc = fakeDocument(pageVideo, {
      videos: [pageVideo],
      mainVideos: [pageVideo],
      pictureInPictureElement: pipVideo,
    });

    await expect(applyMediaCommand({ command: 'toggle-playback' }, doc)).resolves.toBe(true);

    expect(pipVideo.pause).toHaveBeenCalledOnce();
    expect(pageVideo.play).not.toHaveBeenCalled();
  });
});

function fakeVideo(values: Partial<HTMLVideoElement>): HTMLVideoElement {
  return {
    tagName: 'VIDEO',
    paused: true,
    ended: false,
    currentTime: 0,
    duration: 100,
    loop: false,
    play: vi.fn(async () => undefined),
    pause: vi.fn(),
    ...values,
  } as unknown as HTMLVideoElement;
}

function fakeButton(disabled: boolean): HTMLElement {
  return {
    getAttribute: (name: string) => name === 'aria-disabled' && disabled ? 'true' : null,
    hasAttribute: (name: string) => name === 'disabled' && disabled,
    click: vi.fn(),
  } as unknown as HTMLElement;
}

function fakeDocument(
  video: HTMLVideoElement,
  values: {
    previousButton?: HTMLElement;
    nextButton?: HTMLElement;
    player?: { previousVideo?: () => void; nextVideo?: () => void };
    videos?: HTMLVideoElement[];
    mainVideos?: HTMLVideoElement[];
    pictureInPictureElement?: HTMLVideoElement;
  } = {},
): Pick<Document, 'querySelector' | 'querySelectorAll' | 'getElementById'> &
  Partial<Pick<Document, 'pictureInPictureElement'>> {
  const videos = values.videos ?? [video];
  const mainVideos = values.mainVideos ?? [video];
  return {
    querySelector: ((selector: string) => {
      if (selector === 'video') return videos[0] ?? null;
      if (selector === '.ytp-prev-button') return values.previousButton ?? null;
      if (selector === '.ytp-next-button') return values.nextButton ?? null;
      return null;
    }) as Document['querySelector'],
    querySelectorAll: ((selector: string) => {
      if (selector === 'video') return videos;
      if (
        selector === '#movie_player video.html5-main-video'
        || selector === 'ytd-miniplayer video.html5-main-video'
        || selector === 'video.html5-main-video'
        || selector === '#movie_player video'
      ) return mainVideos;
      return [];
    }) as unknown as Document['querySelectorAll'],
    getElementById: (id: string) => id === 'movie_player'
      ? values.player as unknown as HTMLElement ?? null
      : null,
    pictureInPictureElement: values.pictureInPictureElement ?? null,
  };
}
