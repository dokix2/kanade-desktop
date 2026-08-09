import { PLAYBACK_IPC } from '../../shared/playback-ipc.js';
import type { PlaybackCommand } from './player-control.js';

const DEFAULT_TIMEOUT_MS = 3_000;
type Listener = (_event: unknown, payload: unknown) => void;

export interface PlaybackCommandIpcRendererLike {
  send(channel: string, payload: unknown): void;
  on(channel: string, listener: Listener): unknown;
  removeListener(channel: string, listener: Listener): unknown;
}

type Pending = {
  resolve: (applied: boolean) => void;
  timeout: ReturnType<typeof setTimeout>;
};

export class PlaybackCommandClient {
  private readonly pending = new Map<string, Pending>();
  private nextRequestId = 0;

  constructor(
    private readonly ipc: PlaybackCommandIpcRendererLike,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {
    ipc.on(PLAYBACK_IPC.userCommandResult, this.onResult);
  }

  execute(command: PlaybackCommand): Promise<boolean> {
    const requestId = `renderer-user-${++this.nextRequestId}`;
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.pending.delete(requestId);
        resolve(false);
      }, this.timeoutMs);
      this.pending.set(requestId, { resolve, timeout });
      this.ipc.send(PLAYBACK_IPC.userCommand, { requestId, command });
    });
  }

  dispose(): void {
    this.ipc.removeListener(PLAYBACK_IPC.userCommandResult, this.onResult);
    for (const [requestId, pending] of this.pending) {
      clearTimeout(pending.timeout);
      pending.resolve(false);
      this.pending.delete(requestId);
    }
  }

  private readonly onResult: Listener = (_event, payload) => {
    if (!isResult(payload)) return;
    const pending = this.pending.get(payload.requestId);
    if (!pending) return;
    this.pending.delete(payload.requestId);
    clearTimeout(pending.timeout);
    pending.resolve(payload.ok);
  };
}

function isResult(value: unknown): value is { requestId: string; ok: boolean } {
  if (!value || typeof value !== 'object') return false;
  const result = value as Record<string, unknown>;
  return typeof result.requestId === 'string' && typeof result.ok === 'boolean';
}
