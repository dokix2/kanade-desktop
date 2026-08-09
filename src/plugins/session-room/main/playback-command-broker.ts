import { randomUUID } from 'node:crypto';

import type { PlaybackCommandResult } from '../../../lib/playback/playback-coordinator.js';
import { isPlaybackCommand, type PlaybackCommand } from '../../../lib/playback/player-control.js';
import { decideSessionPlaybackCommand } from '../shared/playback-command-policy.js';
import type { SessionEvent } from '../shared/types.js';
import type { SessionStateStore } from './session-state.js';

const DEFAULT_REQUEST_TIMEOUT_MS = 5_000;
const MAX_HANDLED_REQUESTS = 256;

type PendingRequest = {
  resolve: (result: PlaybackCommandResult) => void;
  timeout: ReturnType<typeof setTimeout>;
};

export type SessionPlaybackCommandBrokerDependencies = Readonly<{
  store: SessionStateStore;
  broadcast: (event: SessionEvent) => Promise<void>;
  executeAuthoritative: (command: PlaybackCommand) => Promise<PlaybackCommandResult>;
  createRequestId?: () => string;
  requestTimeoutMs?: number;
}>;

/** Converts guest command intents into host-authoritative room operations. */
export class SessionPlaybackCommandBroker {
  private readonly pending = new Map<string, PendingRequest>();
  private readonly handledRequests = new Map<string, Promise<PlaybackCommandResult>>();

  constructor(private readonly dependencies: SessionPlaybackCommandBrokerDependencies) {}

  async gate(command: PlaybackCommand): Promise<PlaybackCommandResult | null> {
    const state = this.dependencies.store.get();
    if (!state.room) return null;
    if (state.isHost) return this.dependencies.executeAuthoritative(command);
    const role = !state.room ? 'solo' : state.isHost ? 'host' : 'guest';
    const decision = decideSessionPlaybackCommand({
      role,
      permission: state.permission,
      origin: 'local',
    });
    if (decision.action === 'apply-local') return null;
    if (decision.action === 'reject') return { ok: false, error: decision.error };
    return this.requestHost(command);
  }

  async handleEvent(event: SessionEvent): Promise<boolean> {
    if (event.type === 'PLAYBACK_COMMAND_REQUEST') {
      await this.handleRequest(event);
      return true;
    }
    if (event.type === 'PLAYBACK_COMMAND_RESULT') {
      this.handleResult(event);
      return true;
    }
    return false;
  }

  dispose(): void {
    for (const [requestId, pending] of this.pending) {
      clearTimeout(pending.timeout);
      pending.resolve({ ok: false, error: 'SESSION_COMMAND_BROKER_STOPPED' });
      this.pending.delete(requestId);
    }
    this.handledRequests.clear();
  }

  private requestHost(command: PlaybackCommand): Promise<PlaybackCommandResult> {
    const state = this.dependencies.store.get();
    if (!state.room || !state.myMemberKey) {
      return Promise.resolve({ ok: false, error: 'SESSION_NOT_ACTIVE' });
    }
    const requestId = (this.dependencies.createRequestId ?? randomUUID)();
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.pending.delete(requestId);
        resolve({ ok: false, error: 'SESSION_PLAYBACK_COMMAND_TIMEOUT' });
      }, this.dependencies.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS);
      this.pending.set(requestId, { resolve, timeout });
      void this.dependencies.broadcast({
        type: 'PLAYBACK_COMMAND_REQUEST',
        payload: { requestId, command },
        senderMemberKey: state.myMemberKey,
      }).catch((error) => {
        const pending = this.pending.get(requestId);
        if (!pending) return;
        this.pending.delete(requestId);
        clearTimeout(pending.timeout);
        pending.resolve({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    });
  }

  private async handleRequest(
    event: Extract<SessionEvent, { type: 'PLAYBACK_COMMAND_REQUEST' }>,
  ): Promise<void> {
    const state = this.dependencies.store.get();
    if (!state.room || !state.isHost) return;
    const cacheKey = `${state.room.code}:${event.senderMemberKey}:${event.payload.requestId}`;
    let resultPromise = this.handledRequests.get(cacheKey);
    if (!resultPromise) {
      const sender = state.members.get(event.senderMemberKey);
      const allowed = !!sender
        && !sender.isHost
        && state.permission === 'all'
        && isPlaybackCommand(event.payload.command);
      resultPromise = allowed
        ? this.dependencies.executeAuthoritative(event.payload.command)
        : Promise.resolve({ ok: false, error: 'SESSION_PLAYBACK_HOST_ONLY' });
      this.handledRequests.set(cacheKey, resultPromise);
      while (this.handledRequests.size > MAX_HANDLED_REQUESTS) {
        const oldest = this.handledRequests.keys().next().value;
        if (oldest === undefined) break;
        this.handledRequests.delete(oldest);
      }
    }
    const result = await resultPromise;
    await this.dependencies.broadcast({
      type: 'PLAYBACK_COMMAND_RESULT',
      payload: {
        requestId: event.payload.requestId,
        targetMemberKey: event.senderMemberKey,
        ...result,
      },
    });
  }

  private handleResult(
    event: Extract<SessionEvent, { type: 'PLAYBACK_COMMAND_RESULT' }>,
  ): void {
    const state = this.dependencies.store.get();
    if (event.payload.targetMemberKey !== state.myMemberKey) return;
    const pending = this.pending.get(event.payload.requestId);
    if (!pending) return;
    this.pending.delete(event.payload.requestId);
    clearTimeout(pending.timeout);
    pending.resolve(event.payload.ok
      ? { ok: true }
      : { ok: false, error: event.payload.error || 'SESSION_PLAYBACK_COMMAND_FAILED' });
  }
}
