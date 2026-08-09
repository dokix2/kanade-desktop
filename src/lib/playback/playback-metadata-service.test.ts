import { describe, expect, it, vi } from 'vitest';

import { PlaybackMetadataService } from './playback-metadata-service.js';
import type { PlaybackMetadataInput, ResolvedPlaybackMetadata } from './playback-metadata-resolver.js';

const input = (overrides: Partial<PlaybackMetadataInput> = {}): PlaybackMetadataInput => ({
  videoId: 'video-1',
  url: 'https://www.youtube.com/watch?v=video-1',
  uiLang: 'ko',
  domTitle: 'DOM title',
  domChannel: 'DOM channel',
  channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa',
  ...overrides,
});

const result = (title: string): ResolvedPlaybackMetadata => ({
  kind: 'db',
  title,
  canonicalTitle: title,
  artists: 'Artist',
  artistCredits: [],
  channel: { externalId: null, name: 'Channel', url: null },
  originUrl: null,
  thumbnailUrl: 'thumb',
  videoUrl: 'video',
});

describe('PlaybackMetadataService', () => {
  it('deduplicates concurrent and cached resolutions for all consumers', async () => {
    const resolve = vi.fn(async () => result('Resolved'));
    const service = new PlaybackMetadataService({
      getApiBase: () => 'https://api',
      getTitleLanguage: () => 'uilang',
      resolve,
    });

    const [first, second] = await Promise.all([service.resolve(input()), service.resolve(input())]);
    expect(first.title).toBe('Resolved');
    expect(second).toBe(first);
    expect(resolve).toHaveBeenCalledTimes(1);
    await service.resolve(input({ domTitle: 'new DOM title' }));
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it('re-resolves after targeted and global invalidation', async () => {
    const resolve = vi.fn(async (_snapshot: PlaybackMetadataInput) => result(`Resolved ${resolve.mock.calls.length}`));
    const service = new PlaybackMetadataService({
      getApiBase: () => 'https://api',
      getTitleLanguage: () => 'main',
      resolve,
    });

    await service.resolve(input());
    service.invalidate('video-1');
    await service.resolve(input());
    service.invalidateAll();
    await service.resolve(input());
    expect(resolve).toHaveBeenCalledTimes(3);
  });

  it('reuses unchanged fallback objects but refreshes settled DOM metadata without refetching', async () => {
    const fallback: ResolvedPlaybackMetadata = {
      kind: 'fallback',
      title: 'DOM title',
      canonicalTitle: null,
      artists: 'DOM channel',
      artistCredits: [],
      channel: {
        externalId: 'UCaaaaaaaaaaaaaaaaaaaaaa',
        name: 'DOM channel',
        url: 'https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa',
      },
      originUrl: null,
      thumbnailUrl: 'thumb',
      videoUrl: 'https://www.youtube.com/watch?v=video-1',
    };
    const resolve = vi.fn(async () => fallback);
    const service = new PlaybackMetadataService({
      getApiBase: () => 'https://api',
      getTitleLanguage: () => 'uilang',
      resolve,
    });

    const first = await service.resolve(input());
    expect(await service.resolve(input())).toBe(first);
    const changed = await service.resolve(input({ domTitle: 'Settled title' }));
    expect(changed).not.toBe(first);
    expect(changed.title).toBe('Settled title');
    expect(await service.resolve(input({ domTitle: 'Settled title' }))).toBe(changed);
    expect(resolve).toHaveBeenCalledOnce();
  });
});
