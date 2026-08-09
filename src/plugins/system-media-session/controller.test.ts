import { describe, expect, it, vi } from 'vitest';

import type { ResolvedPlaybackMetadata } from '../../lib/playback/playback-metadata-resolver.js';
import type { PlaybackSnapshot } from '../../lib/playback/playback-state-observer.js';
import type { PlaybackCommand } from '../../lib/playback/player-control.js';
import {
  SystemMediaSessionController,
  type MediaSessionAdapter,
} from './controller.js';

describe('SystemMediaSessionController', () => {
  it('maps native media actions to explicit player commands', async () => {
    const session = fakeSession();
    const applied: PlaybackCommand[] = [];
    const apply = vi.fn(async (command: PlaybackCommand) => {
      applied.push(command);
      return true;
    });
    const controller = new SystemMediaSessionController(session, apply, fakeMetadataFactory);
    controller.start();
    controller.update(snapshot(), metadata());

    await session.handlers.get('play')?.({ action: 'play' });
    await session.handlers.get('pause')?.({ action: 'pause' });
    await session.handlers.get('seekbackward')?.({ action: 'seekbackward' });
    await session.handlers.get('seekforward')?.({ action: 'seekforward', seekOffset: 25 });
    await session.handlers.get('seekto')?.({ action: 'seekto', seekTime: 33, fastSeek: true });
    await session.handlers.get('previoustrack')?.({ action: 'previoustrack' });
    await session.handlers.get('nexttrack')?.({ action: 'nexttrack' });
    await session.handlers.get('stop')?.({ action: 'stop' });

    expect(applied).toEqual([
      { command: 'play' },
      { command: 'pause' },
      { command: 'seek-relative', offsetSeconds: -10 },
      { command: 'seek-relative', offsetSeconds: 25 },
      { command: 'seek-to', positionSeconds: 33, fastSeek: true },
      { command: 'previous' },
      { command: 'next' },
      { command: 'stop' },
    ]);
  });

  it('publishes resolved metadata, playback state, rate, and bounded position', () => {
    const session = fakeSession();
    const controller = new SystemMediaSessionController(session, vi.fn(async () => true), fakeMetadataFactory);
    controller.start();
    controller.update(snapshot({
      playing: true,
      paused: false,
      currentTime: 130,
      duration: 120,
      playbackRate: 1.25,
    }), metadata());

    expect(session.metadata).toMatchObject({
      title: 'Resolved title',
      artist: 'Resolved artist',
      album: 'Resolved channel',
      artwork: [{ src: 'https://example.test/art.jpg' }],
    });
    expect(session.playbackState).toBe('playing');
    expect(session.positions.at(-1)).toEqual({
      duration: 120,
      position: 120,
      playbackRate: 1.25,
    });
  });

  it('clears stale now-playing state when playback ends or disappears', () => {
    const session = fakeSession();
    const controller = new SystemMediaSessionController(session, vi.fn(async () => true), fakeMetadataFactory);
    controller.start();
    controller.update(snapshot(), metadata());

    controller.update(snapshot({ ended: true, playing: false, paused: true }), metadata());
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe('none');
    expect(session.positions.at(-1)).toBeUndefined();

    controller.update(null, null);
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe('none');
  });

  it('clears position for live media and unregisters handlers on stop', () => {
    const session = fakeSession();
    const controller = new SystemMediaSessionController(session, vi.fn(async () => true), fakeMetadataFactory);
    controller.start();
    controller.update(snapshot({ isLive: true, duration: Number.POSITIVE_INFINITY }), metadata());
    expect(session.positions.at(-1)).toBeUndefined();

    controller.stop();
    expect([...session.handlers.values()].every((handler) => handler === null)).toBe(true);
    expect(session.metadata).toBeNull();
  });
});

type FakeMediaSession = MediaSessionAdapter & {
  handlers: Map<MediaSessionAction, MediaSessionActionHandler | null>;
  positions: Array<MediaPositionState | undefined>;
};

function fakeSession(): FakeMediaSession {
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  const positions: Array<MediaPositionState | undefined> = [];
  return {
    metadata: null,
    playbackState: 'none',
    handlers,
    positions,
    setActionHandler: (action, handler) => { handlers.set(action, handler); },
    setPositionState: (state) => { positions.push(state); },
  };
}

function fakeMetadataFactory(init: MediaMetadataInit): MediaMetadata {
  return init as unknown as MediaMetadata;
}

function snapshot(overrides: Partial<PlaybackSnapshot> = {}): PlaybackSnapshot {
  return {
    videoId: 'video-1',
    url: 'https://www.youtube.com/watch?v=video-1',
    title: 'DOM title',
    artist: 'DOM artist',
    paused: true,
    playing: false,
    ended: false,
    currentTime: 10,
    duration: 120,
    playbackRate: 1,
    isLive: false,
    loopEnabled: false,
    pictureInPicture: false,
    nativePictureInPicture: false,
    youtubeMiniplayer: false,
    ...overrides,
  };
}

function metadata(): ResolvedPlaybackMetadata {
  return {
    kind: 'db',
    title: 'Resolved title',
    canonicalTitle: 'Resolved title',
    artists: 'Resolved artist',
    artistCredits: [],
    channel: { externalId: 'UC1', name: 'Resolved channel', url: null },
    originUrl: null,
    thumbnailUrl: 'https://example.test/art.jpg',
    videoUrl: 'https://www.youtube.com/watch?v=video-1',
  };
}
