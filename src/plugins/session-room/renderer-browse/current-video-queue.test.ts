// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { readWatchPagePlayerMeta } from './current-video-queue.js';

afterEach(() => document.body.replaceChildren());

describe('readWatchPagePlayerMeta', () => {
  it('combines stable oEmbed identity with native video duration', async () => {
    const video = document.createElement('video');
    Object.defineProperty(video, 'duration', { value: 123.9 });
    document.body.append(video);

    await expect(readWatchPagePlayerMeta('ABCdefGHIJK', {
      document,
      fetchMeta: vi.fn().mockResolvedValue({
        title: 'Song',
        channelName: 'Artist',
      }),
    })).resolves.toEqual({
      title: 'Song',
      channelName: 'Artist',
      duration: 123,
    });
  });

  it('falls back to the video id when oEmbed is unavailable', async () => {
    await expect(readWatchPagePlayerMeta('ABCdefGHIJK', {
      document,
      fetchMeta: vi.fn().mockResolvedValue(null),
    })).resolves.toEqual({
      title: 'ABCdefGHIJK',
      channelName: '',
      duration: 0,
    });
  });
});
