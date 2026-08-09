import { describe, expect, it, vi } from 'vitest';

import { PlaybackCoordinator } from './playback-coordinator.js';

type State = { videoId: string; playing: boolean };
type Command = { command: 'play' | 'pause' };

describe('PlaybackCoordinator', () => {
  it('keeps solo playback on the browse source', async () => {
    const browseExecute = vi.fn(async () => ({ ok: true as const }));
    const coordinator = new PlaybackCoordinator<State, Command>();

    coordinator.register({ id: 1, role: 'browse' }, browseExecute);
    coordinator.requestOwner(1);
    coordinator.publish({ sourceId: 1, sequence: 1, state: { videoId: 'solo', playing: true } });

    expect(coordinator.current).toMatchObject({
      owner: { id: 1, role: 'browse' },
      state: { videoId: 'solo', playing: true },
    });
    await expect(coordinator.execute({ command: 'pause' })).resolves.toEqual({ ok: true });
    expect(browseExecute).toHaveBeenCalledWith(expect.objectContaining({ command: { command: 'pause' } }));
  });

  it('switches state and command ownership atomically after a pending session source publishes', async () => {
    const browseExecute = vi.fn(async () => ({ ok: true as const }));
    const sessionExecute = vi.fn(async () => ({ ok: true as const }));
    const coordinator = new PlaybackCoordinator<State, Command>();

    coordinator.register({ id: 1, role: 'browse' }, browseExecute);
    coordinator.requestOwner(1);
    coordinator.publish({ sourceId: 1, sequence: 1, state: { videoId: 'browse', playing: true } });
    coordinator.register({ id: 2, role: 'session', roomCode: 'abc123' }, sessionExecute);

    coordinator.requestOwner(2);
    expect(coordinator.owner?.id).toBe(1);
    expect(coordinator.pendingOwner?.id).toBe(2);
    expect(coordinator.current.state?.videoId).toBe('browse');

    coordinator.publish({ sourceId: 2, sequence: 1, state: { videoId: 'room-song', playing: true } });

    expect(coordinator.owner?.id).toBe(2);
    expect(coordinator.pendingOwner).toBeNull();
    expect(coordinator.current.state?.videoId).toBe('room-song');
    await coordinator.execute({ command: 'pause' });
    expect(sessionExecute).toHaveBeenCalledOnce();
    expect(browseExecute).not.toHaveBeenCalled();
  });

  it('ignores non-owner publications and stale source sequences', () => {
    const coordinator = new PlaybackCoordinator<State, Command>();
    coordinator.register({ id: 1, role: 'browse' }, vi.fn());
    coordinator.requestOwner(1);
    coordinator.publish({ sourceId: 1, sequence: 3, state: { videoId: 'canonical', playing: true } });
    coordinator.register({ id: 2, role: 'session' }, vi.fn());

    expect(coordinator.publish({
      sourceId: 2,
      sequence: 1,
      state: { videoId: 'inactive', playing: false },
    })).toBe(false);
    expect(coordinator.publish({
      sourceId: 1,
      sequence: 2,
      state: { videoId: 'stale', playing: false },
    })).toBe(false);
    expect(coordinator.current.state?.videoId).toBe('canonical');
  });

  it('accepts a restarted sequence after the same source begins a new document generation', () => {
    const coordinator = new PlaybackCoordinator<State, Command>();
    coordinator.register({ id: 1, role: 'session' }, vi.fn());
    coordinator.requestOwner(1);
    coordinator.publish({
      sourceId: 1,
      sequence: 240,
      state: { videoId: 'before-navigation', playing: false },
    });

    coordinator.beginSourceGeneration(1);

    expect(coordinator.publish({
      sourceId: 1,
      sequence: 1,
      state: { videoId: 'after-navigation', playing: true },
    })).toBe(true);
    expect(coordinator.current.state).toEqual({ videoId: 'after-navigation', playing: true });
  });

  it('falls back to a ready browse source when the session owner disappears', () => {
    const coordinator = new PlaybackCoordinator<State, Command>();
    coordinator.register({ id: 1, role: 'browse' }, vi.fn());
    coordinator.publish({ sourceId: 1, sequence: 1, state: { videoId: 'browse', playing: false } });
    coordinator.register({ id: 2, role: 'session' }, vi.fn());
    coordinator.publish({ sourceId: 2, sequence: 1, state: { videoId: 'session', playing: true } });
    coordinator.requestOwner(2);

    coordinator.unregister(2);

    expect(coordinator.owner).toMatchObject({ id: 1, role: 'browse' });
    expect(coordinator.current.state?.videoId).toBe('browse');
  });
});
