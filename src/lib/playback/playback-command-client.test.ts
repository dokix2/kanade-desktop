import { describe, expect, it } from 'vitest';

import { PLAYBACK_IPC } from '../../shared/playback-ipc.js';
import { PlaybackCommandClient } from './playback-command-client.js';

describe('PlaybackCommandClient', () => {
  it('resolves the result returned for its renderer command request', async () => {
    const ipc = new FakeIpcRenderer();
    const client = new PlaybackCommandClient(ipc);

    const result = client.execute({ command: 'pause' });
    const request = ipc.sent.at(-1)?.payload as { requestId: string };
    ipc.emit(PLAYBACK_IPC.userCommandResult, { requestId: request.requestId, ok: true });

    await expect(result).resolves.toBe(true);
    client.dispose();
  });
});

class FakeIpcRenderer {
  readonly sent: Array<{ channel: string; payload: unknown }> = [];
  private readonly listeners = new Map<string, Set<(_event: unknown, payload: unknown) => void>>();

  send(channel: string, payload: unknown): void { this.sent.push({ channel, payload }); }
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
