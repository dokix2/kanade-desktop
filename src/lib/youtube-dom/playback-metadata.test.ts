/**
 * @vitest-environment jsdom
 * @vitest-environment-options {"url":"https://www.youtube.com/"}
 */
import { beforeEach, describe, expect, it } from 'vitest';

import {
  extractPlaybackArtist,
  extractPlaybackTitle,
  getPlaybackVideoId,
} from './playback-metadata.js';

describe('playback metadata in an isolated renderer world', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <ytd-miniplayer>
        <div id="movie_player" class="ytp-player-minimized">
          <video class="html5-main-video"></video>
        </div>
      </ytd-miniplayer>
    `;
    document.title = 'YouTube';
  });

  it('reads the main-world player identity bridge when YouTube expando methods are hidden', () => {
    document.documentElement.setAttribute('data-kanade-playback-video-id', 'bridged-video');
    document.documentElement.setAttribute('data-kanade-playback-title', 'Bridged title');
    document.documentElement.setAttribute('data-kanade-playback-author', 'Bridged artist');

    expect(getPlaybackVideoId()).toBe('bridged-video');
    expect(extractPlaybackTitle()).toBe('Bridged title');
    expect(extractPlaybackArtist()).toBe('Bridged artist');
  });
});
