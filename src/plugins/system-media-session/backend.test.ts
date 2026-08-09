import { describe, expect, it, vi } from 'vitest';

import type { PlaybackMetadataProvider } from '../../lib/playback/playback-metadata-service.js';
import type { BackendContext } from '../../types/plugins.js';
import { SystemMediaSessionBackend } from './backend.js';
import type { SystemMetadataRequest } from './types.js';

describe('SystemMediaSessionBackend', () => {
  it('returns shared resolved metadata with the renderer request id', async () => {
    const sent: unknown[][] = [];
    const provider = fakeProvider();
    const backend = new SystemMediaSessionBackend(fakeContext(sent), provider);
    const request = metadataRequest('request-1', 'video-1');

    await backend.resolve(request);

    expect(provider.resolve).toHaveBeenCalledWith(request.input);
    expect(sent).toEqual([['metadata-resolved', {
      requestId: 'request-1',
      videoId: 'video-1',
      uiLang: 'ko',
      metadata: expect.objectContaining({ title: 'Resolved video-1' }),
    }]]);
  });

  it('drops a stale resolution after a newer video request wins', async () => {
    let resolveFirst!: (value: ReturnType<typeof resolved>) => void;
    const provider = fakeProvider((input) => input.videoId === 'first'
      ? new Promise((resolve) => { resolveFirst = resolve; })
      : Promise.resolve(resolved(input.videoId)));
    const sent: unknown[][] = [];
    const backend = new SystemMediaSessionBackend(fakeContext(sent), provider);

    const first = backend.resolve(metadataRequest('request-1', 'first'));
    await backend.resolve(metadataRequest('request-2', 'second'));
    resolveFirst(resolved('first'));
    await first;

    expect(sent).toEqual([['metadata-resolved', expect.objectContaining({
      requestId: 'request-2',
      videoId: 'second',
    })]]);
  });

  it('invalidates the shared cache at video and global scope', () => {
    const provider = fakeProvider();
    const backend = new SystemMediaSessionBackend(fakeContext([]), provider);

    backend.invalidate({ videoId: 'video-1' });
    backend.invalidate({ all: true });

    expect(provider.invalidate).toHaveBeenCalledWith('video-1');
    expect(provider.invalidateAll).toHaveBeenCalledOnce();
  });
});

function fakeContext(sent: unknown[][]): BackendContext {
  return {
    ipc: {
      send: (...args) => { sent.push(args); },
      on: vi.fn(() => () => undefined),
      handle: vi.fn(() => () => undefined),
    },
    window: {} as Electron.BrowserWindow,
  };
}

function fakeProvider(
  resolveImpl: PlaybackMetadataProvider['resolve'] = async (input) => resolved(input.videoId),
): PlaybackMetadataProvider & { resolve: ReturnType<typeof vi.fn> } {
  return {
    resolve: vi.fn(resolveImpl),
    invalidate: vi.fn(),
    invalidateAll: vi.fn(),
  };
}

function metadataRequest(requestId: string, videoId: string): SystemMetadataRequest {
  return {
    requestId,
    input: {
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      uiLang: 'ko',
      domTitle: `DOM ${videoId}`,
      domChannel: 'Channel',
      channelId: 'UC1',
      channelUrl: 'https://www.youtube.com/channel/UC1',
    },
  };
}

function resolved(videoId: string) {
  return {
    kind: 'db' as const,
    title: `Resolved ${videoId}`,
    canonicalTitle: `Resolved ${videoId}`,
    artists: 'Artist',
    artistCredits: [],
    channel: { externalId: 'UC1', name: 'Channel', url: null },
    originUrl: null,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}
