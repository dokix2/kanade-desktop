import { describe, expect, it, vi } from 'vitest';

import type { PlaybackSnapshot } from './playback-state-observer.js';
import { PLAYBACK_IPC } from '../../shared/playback-ipc.js';
import { setupPlaybackRendererBridge } from './playback-renderer-bridge.js';

describe('setupPlaybackRendererBridge', () => {
  it('publishes canonical observations and executes routed commands', async () => {
    const ipc = new FakeIpcRenderer();
    let playbackListener: ((snapshot: PlaybackSnapshot | null) => void) | undefined;
    let contextListener: (() => void) | undefined;
    let locale: 'ko' | 'en' = 'ko';
    const apply = vi.fn(async () => true);
    const dispose = setupPlaybackRendererBridge(ipc, {
      observer: {
        subscribe: (listener) => {
          playbackListener = listener;
          return vi.fn();
        },
      },
      applyCommand: apply,
      getLocale: () => locale,
      getChannelId: () => 'UC123',
      navigationAvailable: () => true,
      now: () => 1234,
      subscribeContextChanges: (listener) => {
        contextListener = listener;
        return vi.fn();
      },
      publicationId: 'renderer-document-a',
    });

    playbackListener?.(snapshot('song'));
    expect(ipc.sent.at(-1)).toMatchObject({
      channel: PLAYBACK_IPC.state,
      payload: {
        publicationId: 'renderer-document-a',
        sequence: 1,
        state: {
          videoId: 'song',
          uiLang: 'ko',
          channelId: 'UC123',
          channelUrl: 'https://www.youtube.com/channel/UC123',
          observedAt: 1234,
        },
      },
    });

    ipc.emit(PLAYBACK_IPC.command, {
      requestId: 'request-1',
      command: { command: 'pause' },
      owner: { id: 20, role: 'session' },
    });
    await vi.waitFor(() => expect(apply).toHaveBeenCalledWith({ command: 'pause' }));
    expect(ipc.sent.at(-1)).toEqual({
      channel: PLAYBACK_IPC.commandResult,
      payload: { requestId: 'request-1', ok: true },
    });

    locale = 'en';
    contextListener?.();
    expect(ipc.sent.at(-1)).toMatchObject({
      channel: PLAYBACK_IPC.state,
      payload: {
        sequence: 2,
        state: { videoId: 'song', uiLang: 'en' },
      },
    });

    playbackListener?.(null);
    expect(ipc.sent.at(-1)).toMatchObject({
      channel: PLAYBACK_IPC.state,
      payload: { sequence: 3, state: null },
    });
    dispose();
  });
});

function snapshot(videoId: string): PlaybackSnapshot {
  return {
    videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    title: 'Song',
    artist: 'Artist',
    paused: false,
    playing: true,
    ended: false,
    currentTime: 10,
    duration: 100,
    playbackRate: 1,
    isLive: false,
    loopEnabled: false,
    pictureInPicture: false,
    nativePictureInPicture: false,
    youtubeMiniplayer: false,
  };
}

class FakeIpcRenderer {
  readonly sent: Array<{ channel: string; payload: unknown }> = [];
  private readonly listeners = new Map<string, Set<(_event: unknown, payload: unknown) => void>>();

  send(channel: string, payload: unknown): void {
    this.sent.push({ channel, payload });
  }

  on(channel: string, listener: (_event: unknown, payload: unknown) => void): this {
    const listeners = this.listeners.get(channel) ?? new Set();
    listeners.add(listener);
    this.listeners.set(channel, listeners);
    return this;
  }

  removeListener(channel: string, listener: (_event: unknown, payload: unknown) => void): this {
    this.listeners.get(channel)?.delete(listener);
    return this;
  }

  emit(channel: string, payload: unknown): void {
    for (const listener of this.listeners.get(channel) ?? []) listener({}, payload);
  }
}
