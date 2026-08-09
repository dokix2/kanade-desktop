/**
 * @vitest-environment jsdom
 * @vitest-environment-options {"url":"https://www.youtube.com/"}
 */
import { beforeEach, describe, expect, it } from 'vitest';

import {
  isPictureInPicturePlayback,
  isNativePictureInPicturePlayback,
  isYouTubeMiniplayerPlayback,
  selectActivePlaybackVideo,
} from './active-video.js';

describe('active playback video selection', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: null,
      configurable: true,
    });
  });

  it('prioritizes the native Picture-in-Picture element over the page player', () => {
    document.body.innerHTML = `
      <div id="movie_player"><video class="html5-main-video"></video></div>
      <video id="pip"></video>
    `;
    const main = document.querySelector('#movie_player video') as HTMLVideoElement;
    const pip = document.querySelector('#pip') as HTMLVideoElement;
    setPlayback(main, { paused: false, readyState: 4 });
    setPlayback(pip, { paused: false, readyState: 4 });
    Object.defineProperty(document, 'pictureInPictureElement', {
      value: pip,
      configurable: true,
    });

    expect(selectActivePlaybackVideo(document)).toBe(pip);
    expect(isPictureInPicturePlayback(pip, document)).toBe(true);
    expect(isNativePictureInPicturePlayback(pip, document)).toBe(true);
    expect(isYouTubeMiniplayerPlayback(pip)).toBe(false);
  });

  it('selects the YouTube main player instead of an unrelated playing preview', () => {
    window.history.replaceState({}, '', '/watch?v=main');
    document.body.innerHTML = `
      <video id="preview"></video>
      <div id="movie_player"><video id="main" class="html5-main-video"></video></div>
    `;
    const preview = document.querySelector('#preview') as HTMLVideoElement;
    const main = document.querySelector('#main') as HTMLVideoElement;
    setPlayback(preview, { paused: false, readyState: 4 });
    setPlayback(main, { paused: true, readyState: 4 });
    expect(selectActivePlaybackVideo(document)).toBe(main);
  });

  it('recognizes the YouTube miniplayer and keeps tracking its main video', () => {
    document.body.innerHTML = `
      <ytd-miniplayer>
        <div id="movie_player" class="ytp-player-minimized">
          <video id="mini" class="html5-main-video"></video>
        </div>
      </ytd-miniplayer>
      <video id="preview"></video>
    `;
    const mini = document.querySelector('#mini') as HTMLVideoElement;
    const preview = document.querySelector('#preview') as HTMLVideoElement;
    setPlayback(mini, { paused: false, readyState: 4 });
    setPlayback(preview, { paused: false, readyState: 4 });

    expect(selectActivePlaybackVideo(document)).toBe(mini);
    expect(isPictureInPicturePlayback(mini, document)).toBe(true);
    expect(isNativePictureInPicturePlayback(mini, document)).toBe(false);
    expect(isYouTubeMiniplayerPlayback(mini)).toBe(true);
  });

  it('keeps a paused YouTube miniplayer as the current media', () => {
    document.body.innerHTML = `
      <ytd-miniplayer>
        <div id="movie_player" class="ytp-player-minimized">
          <video id="mini" class="html5-main-video"></video>
        </div>
      </ytd-miniplayer>
    `;
    const mini = document.querySelector('#mini') as HTMLVideoElement;
    setPlayback(mini, { paused: true, readyState: 4 });

    expect(selectActivePlaybackVideo(document)).toBe(mini);
  });

  it('rejects a stale paused player after navigating to the YouTube home page', () => {
    document.body.innerHTML = `
      <div id="movie_player"><video class="html5-main-video"></video></div>
    `;
    const stale = document.querySelector('video') as HTMLVideoElement;
    setPlayback(stale, { paused: true, readyState: 4 });

    expect(selectActivePlaybackVideo(document)).toBeNull();
  });

  it('does not treat a playing YouTube hover preview as current media', () => {
    document.body.innerHTML = '<ytd-video-preview><video id="preview"></video></ytd-video-preview>';
    const preview = document.querySelector('#preview') as HTMLVideoElement;
    setPlayback(preview, { paused: false, readyState: 4 });

    expect(selectActivePlaybackVideo(document)).toBeNull();
  });
});

function setPlayback(
  video: HTMLVideoElement,
  values: Partial<Pick<HTMLVideoElement, 'paused' | 'ended' | 'readyState'>>,
): void {
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(video, key, { value, configurable: true });
  }
}
