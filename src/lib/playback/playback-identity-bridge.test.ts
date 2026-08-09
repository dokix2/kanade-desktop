/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from 'vitest';

import {
  installPlaybackIdentityBridgeInWorld,
  MAIN_WORLD_PLAYBACK_IDENTITY_BRIDGE_SOURCE,
  readBridgedPlaybackIdentity,
} from './playback-identity-bridge.js';

describe('main-world playback identity bridge', () => {
  it('publishes YouTube player identity and refreshes it on the same video element', async () => {
    document.body.innerHTML = `
      <ytd-miniplayer>
        <div id="movie_player"><video class="html5-main-video"></video></div>
      </ytd-miniplayer>
    `;
    const player = document.querySelector('#movie_player') as HTMLElement & {
      getVideoData: () => { video_id: string; title: string; author: string };
    };
    const video = document.querySelector('video') as HTMLVideoElement;
    let identity = { video_id: 'first', title: 'First title', author: 'First artist' };
    player.getVideoData = () => identity;
    const target: Record<string, unknown> = {};
    const dispose = installPlaybackIdentityBridgeInWorld(
      target,
      document,
      MutationObserver,
      queueMicrotask,
    );

    expect(readBridgedPlaybackIdentity(document)).toEqual({
      videoId: 'first',
      title: 'First title',
      author: 'First artist',
    });

    identity = { video_id: 'second', title: 'Second title', author: 'Second artist' };
    video.dispatchEvent(new Event('loadedmetadata'));
    await vi.waitFor(() => expect(readBridgedPlaybackIdentity(document).videoId).toBe('second'));

    dispose();
    expect(target.__kanadePlaybackIdentityBridge).toBeUndefined();
  });

  it('serializes into a self-contained script executable in the page main world', () => {
    document.body.innerHTML = '<div id="movie_player"><video class="html5-main-video"></video></div>';
    const player = document.querySelector('#movie_player') as HTMLElement & {
      getVideoData: () => { video_id: string; title: string; author: string };
    };
    player.getVideoData = () => ({
      video_id: 'serialized',
      title: 'Serialized title',
      author: 'Serialized artist',
    });
    const execute = new Function(
      'globalThis',
      'document',
      'MutationObserver',
      'queueMicrotask',
      MAIN_WORLD_PLAYBACK_IDENTITY_BRIDGE_SOURCE,
    );

    execute(window, document, MutationObserver, queueMicrotask);

    expect(readBridgedPlaybackIdentity(document).videoId).toBe('serialized');
    const bridge = (window as unknown as Record<string, unknown>).__kanadePlaybackIdentityBridge as {
      dispose: () => void;
    };
    bridge.dispose();
  });
});
