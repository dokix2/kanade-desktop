import { describe, expect, it, vi } from 'vitest';

import { SessionStateStore } from './session-state.js';
import { SessionPlaybackCommandBroker } from './playback-command-broker.js';

describe('SessionPlaybackCommandBroker', () => {
  it('routes a host command through the authoritative session executor', async () => {
    const store = hostStore('playlist');
    const executeAuthoritative = vi.fn(async () => ({ ok: true as const }));
    const broker = new SessionPlaybackCommandBroker({
      store,
      broadcast: vi.fn(),
      executeAuthoritative,
    });

    await expect(broker.gate({ command: 'next' })).resolves.toEqual({ ok: true });
    expect(executeAuthoritative).toHaveBeenCalledWith({ command: 'next' });
  });

  it('rejects a guest command without broadcasting under playlist permission', async () => {
    const store = guestStore('playlist');
    const broadcast = vi.fn();
    const broker = new SessionPlaybackCommandBroker({
      store,
      broadcast,
      executeAuthoritative: vi.fn(),
    });

    await expect(broker.gate({ command: 'pause' })).resolves.toEqual({
      ok: false,
      error: 'SESSION_PLAYBACK_HOST_ONLY',
    });
    expect(broadcast).not.toHaveBeenCalled();
  });

  it('turns an all-permission guest command into a host request and resolves its result', async () => {
    const store = guestStore('all');
    const broadcast = vi.fn(async () => undefined);
    const broker = new SessionPlaybackCommandBroker({
      store,
      broadcast,
      executeAuthoritative: vi.fn(),
      createRequestId: () => 'request-1',
    });

    const result = broker.gate({ command: 'seek-relative', offsetSeconds: 10 });
    await vi.waitFor(() => expect(broadcast).toHaveBeenCalledWith({
      type: 'PLAYBACK_COMMAND_REQUEST',
      payload: { requestId: 'request-1', command: { command: 'seek-relative', offsetSeconds: 10 } },
      senderMemberKey: 'guest',
    }));
    await broker.handleEvent({
      type: 'PLAYBACK_COMMAND_RESULT',
      payload: { requestId: 'request-1', targetMemberKey: 'guest', ok: true },
    });

    await expect(result).resolves.toEqual({ ok: true });
  });

  it('lets the host validate and execute a guest request authoritatively', async () => {
    const store = hostStore('all');
    const broadcast = vi.fn(async () => undefined);
    const executeAuthoritative = vi.fn(async () => ({ ok: true as const }));
    const broker = new SessionPlaybackCommandBroker({ store, broadcast, executeAuthoritative });

    await broker.handleEvent({
      type: 'PLAYBACK_COMMAND_REQUEST',
      payload: { requestId: 'request-2', command: { command: 'pause' } },
      senderMemberKey: 'guest',
    });

    expect(executeAuthoritative).toHaveBeenCalledWith({ command: 'pause' });
    expect(broadcast).toHaveBeenCalledWith({
      type: 'PLAYBACK_COMMAND_RESULT',
      payload: { requestId: 'request-2', targetMemberKey: 'guest', ok: true },
    });
  });

  it('executes a duplicated guest request only once and replays the cached result', async () => {
    const store = hostStore('all');
    const broadcast = vi.fn(async () => undefined);
    const executeAuthoritative = vi.fn(async () => ({ ok: true as const }));
    const broker = new SessionPlaybackCommandBroker({ store, broadcast, executeAuthoritative });
    const request = {
      type: 'PLAYBACK_COMMAND_REQUEST' as const,
      payload: { requestId: 'duplicate-request', command: { command: 'toggle-playback' } as const },
      senderMemberKey: 'guest',
    };

    await Promise.all([broker.handleEvent(request), broker.handleEvent(request)]);

    expect(executeAuthoritative).toHaveBeenCalledOnce();
    expect(broadcast).toHaveBeenCalledTimes(2);
    expect(broadcast).toHaveBeenNthCalledWith(1, {
      type: 'PLAYBACK_COMMAND_RESULT',
      payload: {
        requestId: 'duplicate-request',
        targetMemberKey: 'guest',
        ok: true,
      },
    });
  });
});

function guestStore(permission: 'host-only' | 'playlist' | 'all'): SessionStateStore {
  const store = new SessionStateStore();
  store.initRoom({ code: 'room', myMemberKey: 'guest', isHost: false });
  store.setMembers([
    { memberKey: 'host', displayName: 'Host', joinedAt: 0, isHost: true },
    { memberKey: 'guest', displayName: 'Guest', joinedAt: 1, isHost: false },
  ]);
  store.setPermission(permission);
  return store;
}

function hostStore(permission: 'host-only' | 'playlist' | 'all'): SessionStateStore {
  const store = new SessionStateStore();
  store.initRoom({ code: 'room', myMemberKey: 'host', isHost: true });
  store.setMembers([
    { memberKey: 'host', displayName: 'Host', joinedAt: 0, isHost: true },
    { memberKey: 'guest', displayName: 'Guest', joinedAt: 1, isHost: false },
  ]);
  store.setPermission(permission);
  return store;
}
