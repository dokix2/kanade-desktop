import { describe, expect, it, vi } from 'vitest';

import { resolveQueueMetadata } from './queue-metadata.js';

describe('resolveQueueMetadata', () => {
  it('uses shared server and language-aware metadata while preserving duration', async () => {
    const provider = {
      resolve: vi.fn(async () => ({
        kind: 'db' as const,
        title: '서버 제목',
        canonicalTitle: 'Original',
        artists: 'Artist',
        artistCredits: [],
        channel: { externalId: 'UC1', name: '공식 채널', url: null },
        originUrl: null,
        thumbnailUrl: 'https://img/video-1.jpg',
        videoUrl: 'https://www.youtube.com/watch?v=video-1',
      })),
      invalidate: vi.fn(),
      invalidateAll: vi.fn(),
    };

    await expect(resolveQueueMetadata(provider, {
      videoId: 'video-1',
      videoTitle: 'oEmbed title',
      channelName: 'oEmbed channel',
      videoDuration: 123,
      uiLang: 'ko',
    })).resolves.toEqual({
      videoId: 'video-1',
      videoTitle: '서버 제목',
      channelName: '공식 채널',
      videoDuration: 123,
    });
  });
});
