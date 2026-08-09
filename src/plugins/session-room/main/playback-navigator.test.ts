import { describe, expect, it, vi } from 'vitest';

import { SessionStateStore } from './session-state.js';
import { SessionPlaybackNavigator } from './playback-navigator.js';

describe('SessionPlaybackNavigator', () => {
  it('uses the shared queue for next instead of YouTube recommendations', async () => {
    const store = storeWithCurrentAndNext();
    const setCurrentLocal = vi.fn(async () => undefined);
    const loadVideo = vi.fn();
    const navigator = new SessionPlaybackNavigator({
      store,
      setCurrentLocal,
      previousLocal: vi.fn(),
      loadVideo,
      executePlayer: vi.fn(),
      getPosition: () => 0,
    });

    await expect(navigator.execute({ command: 'next' })).resolves.toEqual({ ok: true });
    expect(setCurrentLocal).toHaveBeenCalledWith('b');
    expect(loadVideo).toHaveBeenCalledWith({ videoId: 'video-b' });
  });

  it('restarts the current track when previous is pressed after five seconds', async () => {
    const executePlayer = vi.fn(async () => ({ ok: true as const }));
    const navigator = new SessionPlaybackNavigator({
      store: storeWithCurrentAndNext(),
      setCurrentLocal: vi.fn(),
      previousLocal: vi.fn(),
      loadVideo: vi.fn(),
      executePlayer,
      getPosition: () => 12,
    });

    await navigator.execute({ command: 'previous' });
    expect(executePlayer).toHaveBeenCalledWith({ command: 'seek-to', positionSeconds: 0 });
  });

  it('loads session history when previous is pressed near the beginning', async () => {
    const previous = queueItem('previous', 'video-previous', 0);
    const loadVideo = vi.fn();
    const navigator = new SessionPlaybackNavigator({
      store: storeWithCurrentAndNext(),
      setCurrentLocal: vi.fn(),
      previousLocal: vi.fn(async () => previous),
      loadVideo,
      executePlayer: vi.fn(),
      getPosition: () => 2,
    });

    await expect(navigator.execute({ command: 'previous' })).resolves.toEqual({ ok: true });
    expect(loadVideo).toHaveBeenCalledWith({ videoId: 'video-previous' });
  });
});

function storeWithCurrentAndNext(): SessionStateStore {
  const store = new SessionStateStore();
  store.initRoom({ code: 'room', myMemberKey: 'host', isHost: true });
  store.addQueueItem(queueItem('a', 'video-a', 0));
  store.addQueueItem(queueItem('b', 'video-b', 1));
  store.setCurrentItem('a');
  return store;
}

function queueItem(id: string, videoId: string, score: number) {
  return {
    id,
    videoId,
    videoTitle: id,
    channelName: '',
    videoDuration: 0,
    addedBy: { memberKey: 'host', displayName: 'Host' },
    addedAt: score,
    priorityScore: score,
  };
}
