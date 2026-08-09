import { describe, expect, it, vi } from 'vitest';

import type { PlaybackObservation } from '../lib/playback/playback-observation.js';
import { PLAYBACK_IPC } from '../shared/playback-ipc.js';
import { PlaybackCoordinatorService } from './playback-coordinator-service.js';

describe('PlaybackCoordinatorService', () => {
  it('accepts state only from the owner and routes commands to that renderer', async () => {
    const ipc = new FakeIpcMain();
    const service = new PlaybackCoordinatorService(ipc);
    const browse = new FakeWindow(10);
    const session = new FakeWindow(20);
    service.registerWindow(browse, { role: 'browse' });
    service.activateWindow(10);

    ipc.emit(PLAYBACK_IPC.state, 10, publication(1, 'browse-song'));
    service.registerWindow(session, { role: 'session', roomCode: 'abc123' });
    service.activateWindow(20);
    expect(service.current.state?.videoId).toBe('browse-song');

    ipc.emit(PLAYBACK_IPC.state, 20, publication(1, 'session-song'));
    ipc.emit(PLAYBACK_IPC.state, 10, publication(2, 'ignored-browse-song'));
    expect(service.current.state?.videoId).toBe('session-song');

    const resultPromise = service.execute({ command: 'pause' });
    await Promise.resolve();
    const sent = session.webContents.sent.find((message) => message.channel === PLAYBACK_IPC.command);
    expect(sent).toMatchObject({
      channel: PLAYBACK_IPC.command,
      payload: { command: { command: 'pause' } },
    });
    ipc.emit(PLAYBACK_IPC.commandResult, 20, {
      requestId: (sent?.payload as { requestId: string }).requestId,
      ok: true,
    });
    await expect(resultPromise).resolves.toEqual({ ok: true });
    expect(browse.webContents.sent.filter((message) => message.channel === PLAYBACK_IPC.command))
      .toHaveLength(0);
    expect(browse.webContents.sent.at(-1)).toMatchObject({
      channel: PLAYBACK_IPC.ownership,
      payload: { active: false },
    });
  });

  it('accepts sequence 1 from a reloaded renderer document and rejects late packets from the retired document', () => {
    const ipc = new FakeIpcMain();
    const service = new PlaybackCoordinatorService(ipc);
    const session = new FakeWindow(20);
    service.registerWindow(session, { role: 'session' });
    service.activateWindow(20);

    ipc.emit(PLAYBACK_IPC.state, 20, publication(240, 'before-navigation', 'document-a'));
    ipc.emit(PLAYBACK_IPC.state, 20, publication(1, 'after-navigation', 'document-b'));
    ipc.emit(PLAYBACK_IPC.state, 20, publication(241, 'late-old-document', 'document-a'));

    expect(service.current.state?.videoId).toBe('after-navigation');
  });

  it('reaffirms ownership when the owner renderer publishes from a reloaded document', () => {
    const ipc = new FakeIpcMain();
    const service = new PlaybackCoordinatorService(ipc);
    const session = new FakeWindow(20);
    service.registerWindow(session, { role: 'session' });
    service.activateWindow(20);
    ipc.emit(PLAYBACK_IPC.state, 20, publication(1, 'before-navigation', 'document-a'));
    const ownershipBeforeReload = session.webContents.sent.filter(
      (message) => message.channel === PLAYBACK_IPC.ownership,
    ).length;

    ipc.emit(PLAYBACK_IPC.state, 20, publication(1, 'after-navigation', 'document-b'));

    const ownershipMessages = session.webContents.sent.filter(
      (message) => message.channel === PLAYBACK_IPC.ownership,
    );
    expect(ownershipMessages).toHaveLength(ownershipBeforeReload + 1);
    expect(ownershipMessages.at(-1)).toEqual({
      channel: PLAYBACK_IPC.ownership,
      payload: { active: true, owner: { id: 20, role: 'session' } },
    });
  });

  it('falls back to browse playback when the active session window closes', () => {
    const ipc = new FakeIpcMain();
    const service = new PlaybackCoordinatorService(ipc);
    const browse = new FakeWindow(10);
    const session = new FakeWindow(20);
    service.registerWindow(browse, { role: 'browse' });
    ipc.emit(PLAYBACK_IPC.state, 10, publication(1, 'browse-song'));
    service.registerWindow(session, { role: 'session' });
    ipc.emit(PLAYBACK_IPC.state, 20, publication(1, 'session-song'));
    service.activateWindow(20);

    session.close();

    expect(service.current.owner).toMatchObject({ id: 10, role: 'browse' });
    expect(service.current.state?.videoId).toBe('browse-song');
  });

  it('applies a command gate to user commands but lets authoritative synchronization bypass it', async () => {
    const ipc = new FakeIpcMain();
    const service = new PlaybackCoordinatorService(ipc);
    const session = new FakeWindow(20);
    service.registerWindow(session, { role: 'session' });
    service.activateWindow(20);
    ipc.emit(PLAYBACK_IPC.state, 20, publication(1, 'session-song'));
    service.setCommandGate(async () => ({ ok: false, error: 'SESSION_PLAYBACK_HOST_ONLY' }));

    await expect(service.execute({ command: 'pause' })).resolves.toEqual({
      ok: false,
      error: 'SESSION_PLAYBACK_HOST_ONLY',
    });
    expect(session.webContents.sent.filter((message) => message.channel === PLAYBACK_IPC.command))
      .toHaveLength(0);

    const authoritative = service.executeAuthoritative({ command: 'pause' });
    const command = session.webContents.sent.find((message) => message.channel === PLAYBACK_IPC.command)!;
    ipc.emit(PLAYBACK_IPC.commandResult, 20, {
      requestId: (command.payload as { requestId: string }).requestId,
      ok: true,
    });
    await expect(authoritative).resolves.toEqual({ ok: true });
  });

  it('accepts renderer user commands only from the active playback owner', async () => {
    const ipc = new FakeIpcMain();
    const service = new PlaybackCoordinatorService(ipc);
    const browse = new FakeWindow(10);
    const session = new FakeWindow(20);
    service.registerWindow(browse, { role: 'browse' });
    ipc.emit(PLAYBACK_IPC.state, 10, publication(1, 'browse-song'));
    service.registerWindow(session, { role: 'session' });
    service.activateWindow(20);
    ipc.emit(PLAYBACK_IPC.state, 20, publication(1, 'session-song'));
    const gate = vi.fn(async () => ({ ok: false as const, error: 'SESSION_PLAYBACK_HOST_ONLY' }));
    service.setCommandGate(gate);

    ipc.emit(PLAYBACK_IPC.userCommand, 10, {
      requestId: 'browse-command',
      command: { command: 'pause' },
    });
    expect(ipc.repliesFor(10).at(-1)).toEqual({
      channel: PLAYBACK_IPC.userCommandResult,
      payload: {
        requestId: 'browse-command',
        ok: false,
        error: 'PLAYBACK_SOURCE_NOT_OWNER',
      },
    });
    expect(gate).not.toHaveBeenCalled();

    ipc.emit(PLAYBACK_IPC.userCommand, 20, {
      requestId: 'session-command',
      command: { command: 'pause' },
    });
    await vi.waitFor(() => {
      expect(gate).toHaveBeenCalledWith({ command: 'pause' });
      expect(ipc.repliesFor(20)).toHaveLength(1);
    });
    expect(ipc.repliesFor(20).at(-1)).toEqual({
      channel: PLAYBACK_IPC.userCommandResult,
      payload: {
        requestId: 'session-command',
        ok: false,
        error: 'SESSION_PLAYBACK_HOST_ONLY',
      },
    });
  });
});

function publication(sequence: number, videoId: string, publicationId = 'document-a') {
  return { publicationId, sequence, state: { videoId } as PlaybackObservation };
}

class FakeIpcMain {
  private readonly listeners = new Map<string, Set<(event: FakeIpcEvent, payload: unknown) => void>>();
  private readonly replies = new Map<number, Array<{ channel: string; payload: unknown }>>();

  on(channel: string, listener: (event: FakeIpcEvent, payload: unknown) => void): this {
    const listeners = this.listeners.get(channel) ?? new Set();
    listeners.add(listener);
    this.listeners.set(channel, listeners);
    return this;
  }

  removeListener(channel: string, listener: (event: FakeIpcEvent, payload: unknown) => void): this {
    this.listeners.get(channel)?.delete(listener);
    return this;
  }

  emit(channel: string, senderId: number, payload: unknown): void {
    const event = {
      sender: {
        id: senderId,
        send: (replyChannel: string, replyPayload: unknown) => {
          const replies = this.replies.get(senderId) ?? [];
          replies.push({ channel: replyChannel, payload: replyPayload });
          this.replies.set(senderId, replies);
        },
      },
    };
    for (const listener of this.listeners.get(channel) ?? []) listener(event, payload);
  }

  repliesFor(senderId: number): Array<{ channel: string; payload: unknown }> {
    return this.replies.get(senderId) ?? [];
  }
}

type FakeIpcEvent = { sender: { id: number; send: (channel: string, payload: unknown) => void } };

class FakeWindow {
  readonly webContents: FakeWebContents;
  private readonly closedListeners = new Set<() => void>();

  constructor(id: number) {
    this.webContents = new FakeWebContents(id);
  }

  on(event: 'closed', listener: () => void): this {
    if (event === 'closed') this.closedListeners.add(listener);
    return this;
  }

  removeListener(event: 'closed', listener: () => void): this {
    if (event === 'closed') this.closedListeners.delete(listener);
    return this;
  }

  close(): void {
    for (const listener of this.closedListeners) listener();
  }
}

class FakeWebContents {
  readonly sent: Array<{ channel: string; payload: unknown }> = [];

  constructor(readonly id: number) {}

  send(channel: string, payload: unknown): void {
    this.sent.push({ channel, payload });
  }

  isDestroyed(): boolean { return false; }
}
