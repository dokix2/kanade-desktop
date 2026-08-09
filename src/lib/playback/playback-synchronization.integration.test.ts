/**
 * @vitest-environment jsdom
 * @vitest-environment-options {"url":"https://www.youtube.com/watch?v=sync-song"}
 */
import { describe, expect, it, vi } from 'vitest';

import { executeRendererMediaCommand } from '../../plugins/media-control-api/renderer.js';
import {
  SystemMediaSessionController,
  type MediaSessionAdapter,
} from '../../plugins/system-media-session/controller.js';
import { NativePictureInPictureController } from './native-picture-in-picture.js';
import {
  PlaybackStateObserver,
  type PlaybackSnapshot,
} from './playback-state-observer.js';
import { applyPlaybackCommand } from './player-control.js';

describe('playback surface synchronization', () => {
  it('keeps direct UI, system media, local API, and native PiP on one video state', async () => {
    document.body.innerHTML = '<div id="movie_player"><video class="html5-main-video"></video></div>';
    const video = document.querySelector('video') as HTMLVideoElement;
    const fixture = installMutableVideo(video);
    const observer = new PlaybackStateObserver({
      document,
      window,
      mutationObserver: MutationObserver,
      now: Date.now,
      title: () => 'Synchronized Song',
      artist: () => 'Synchronized Artist',
      playerVideoId: () => 'sync-song',
      isLive: () => false,
    });
    const apiSnapshots: Array<PlaybackSnapshot | null> = [];
    const session = fakeSession();
    const systemMedia = new SystemMediaSessionController(
      session,
      (command) => applyPlaybackCommand(command, document),
      (init) => init as unknown as MediaMetadata,
    );
    systemMedia.start();
    const unsubscribeApi = observer.subscribe((snapshot) => apiSnapshots.push(snapshot));
    const unsubscribeSystem = observer.subscribe((snapshot) => systemMedia.update(snapshot, null));

    await video.play();
    expect(apiSnapshots.at(-1)?.playing).toBe(true);
    expect(session.playbackState).toBe('playing');

    session.handlers.get('pause')?.({ action: 'pause' });
    await vi.waitFor(() => expect(apiSnapshots.at(-1)?.paused).toBe(true));
    expect(session.playbackState).toBe('paused');

    await expect(executeRendererMediaCommand({
      commandId: 'api-play',
      command: { command: 'toggle-playback' },
    }, (command) => applyPlaybackCommand(command, document))).resolves.toEqual({
      commandId: 'api-play',
      ok: true,
    });
    expect(apiSnapshots.at(-1)?.playing).toBe(true);
    expect(session.playbackState).toBe('playing');

    const pip = new NativePictureInPictureController(document);
    await pip.setEnabled(true);
    observer.refresh();
    expect(apiSnapshots.at(-1)).toMatchObject({
      videoId: 'sync-song',
      nativePictureInPicture: true,
      youtubeMiniplayer: false,
      playing: true,
    });
    expect(session.playbackState).toBe('playing');

    await pip.setEnabled(false);
    observer.refresh();
    expect(apiSnapshots.at(-1)?.nativePictureInPicture).toBe(false);
    expect(fixture.requestPictureInPicture).toHaveBeenCalledOnce();
    expect(fixture.exitPictureInPicture).toHaveBeenCalledOnce();

    unsubscribeSystem();
    unsubscribeApi();
    systemMedia.stop();
  });
});

function installMutableVideo(video: HTMLVideoElement) {
  let paused = true;
  let currentTime = 12;
  let pictureInPictureElement: HTMLVideoElement | null = null;
  Object.defineProperties(video, {
    paused: { configurable: true, get: () => paused },
    ended: { configurable: true, get: () => false },
    currentTime: {
      configurable: true,
      get: () => currentTime,
      set: (value: number) => { currentTime = value; },
    },
    duration: { configurable: true, get: () => 120 },
    playbackRate: { configurable: true, get: () => 1 },
    readyState: { configurable: true, get: () => 4 },
    loop: { configurable: true, writable: true, value: false },
    disablePictureInPicture: { configurable: true, get: () => false },
  });
  video.play = vi.fn(async () => {
    paused = false;
    video.dispatchEvent(new Event('play'));
  });
  video.pause = vi.fn(() => {
    paused = true;
    video.dispatchEvent(new Event('pause'));
  });
  const requestPictureInPicture = vi.fn(async () => {
    pictureInPictureElement = video;
    video.dispatchEvent(new Event('enterpictureinpicture'));
    return {} as PictureInPictureWindow;
  });
  Object.defineProperty(video, 'requestPictureInPicture', {
    configurable: true,
    value: requestPictureInPicture,
  });
  const exitPictureInPicture = vi.fn(async () => {
    pictureInPictureElement = null;
    video.dispatchEvent(new Event('leavepictureinpicture'));
  });
  Object.defineProperties(document, {
    pictureInPictureEnabled: { configurable: true, value: true },
    pictureInPictureElement: {
      configurable: true,
      get: () => pictureInPictureElement,
    },
    exitPictureInPicture: { configurable: true, value: exitPictureInPicture },
  });
  return { requestPictureInPicture, exitPictureInPicture };
}

type FakeMediaSession = MediaSessionAdapter & {
  handlers: Map<MediaSessionAction, MediaSessionActionHandler | null>;
};

function fakeSession(): FakeMediaSession {
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  return {
    metadata: null,
    playbackState: 'none',
    handlers,
    setActionHandler: (action, handler) => { handlers.set(action, handler); },
    setPositionState: () => undefined,
  };
}
