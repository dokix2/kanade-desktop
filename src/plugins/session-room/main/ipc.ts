// src/plugins/session-room/main/ipc.ts
import { randomUUID } from 'node:crypto';
import type { BackendContext } from '../../../types/plugins.js';
import type { RoomController } from './room-controller.js';
import type { SessionStateStore } from './session-state.js';
import type { QueueManager } from './queue-manager.js';
import type { RealtimeClient } from './realtime-client.js';
import type { PermissionMode, PlayerState } from '../shared/types.js';
import { getSessionDisplayName } from '../../../config/store.js';
import { toIpcState } from './state-projection.js';
import { isPlaybackCommand, type PlaybackCommand } from '../../../lib/playback/player-control.js';
import type { PlaybackCommandResult } from '../../../lib/playback/playback-coordinator.js';
import { canApplyQueueOp } from '../shared/permissions.js';
import type { QueueOp } from '../shared/types.js';

export interface IpcDeps {
  ctx: BackendContext;
  controller: RoomController;
  store: SessionStateStore;
  queue: QueueManager;
  realtime: RealtimeClient;
  pushState: () => void;
  broadcastHostLoad: (args: { videoId: string }) => void;
  executePlaybackCommand?: (command: PlaybackCommand) => Promise<PlaybackCommandResult>;
  advancePlayback?: () => Promise<PlaybackCommandResult>;
  resolveQueueMetadata?: (input: {
    videoId: string;
    videoTitle: string;
    channelName: string;
    videoDuration: number;
  }) => Promise<{
    videoId: string;
    videoTitle: string;
    channelName: string;
    videoDuration: number;
  }>;
}

export function setupIpc(deps: IpcDeps): void {
  const { ctx, controller, store, pushState } = deps;

  ctx.ipc.handle('create', async (args) => {
    const a = args as { displayName: string; initialVideoId: string | null };
    const r = await controller.createSession(a);
    pushState(); // immediate menu/UI sync — don't wait for first onPresence
    return r;
  });

  ctx.ipc.handle('join', async (args) => {
    const a = args as { roomCode: string; displayName: string };
    const r = await controller.joinSession(a);
    pushState();
    return r;
  });

  ctx.ipc.handle('leave', async () => {
    await controller.leaveSession();
    pushState();
    return {};
  });

  ctx.ipc.handle('getDisplayName', () => {
    return getSessionDisplayName();
  });

  ctx.ipc.handle('getState', () => {
    return toIpcState(store);
  });

  ctx.ipc.handle('player.command', async (args) => {
    const command = (args as { command?: unknown })?.command;
    if (!isPlaybackCommand(command)) return { ok: false, error: 'INVALID_PLAYBACK_COMMAND' };
    if (!deps.executePlaybackCommand) return { ok: false, error: 'PLAYBACK_COORDINATOR_UNAVAILABLE' };
    return deps.executePlaybackCommand(command);
  });

  ctx.ipc.handle('queue.add', async (args) => {
    let a = args as { videoId: string; videoTitle: string; channelName: string; videoDuration: number };
    // Permission check: non-host can't add when permission is host-only.
    // Without this, the renderer would optimistically add to local queue and
    // broadcast — peers would silently drop via canApplyQueueOp, leaving the
    // sender with a phantom local item and no user feedback.
    const s = deps.store.get();
    if (!s.isHost && s.permission === 'host-only') {
      throw new Error('permission-denied:host-only');
    }
    if (deps.resolveQueueMetadata) a = await deps.resolveQueueMetadata(a);
    return deps.queue.addLocal(a);
  });

  ctx.ipc.handle('queue.remove', async (args) => {
    const itemId = (args as { itemId: string }).itemId;
    assertLocalQueueOpAllowed(deps, { op: 'remove', itemId });
    return deps.queue.removeLocal(itemId);
  });

  ctx.ipc.handle('queue.reorder', async (args) => {
    const a = args as { itemId: string; toIndex: number };
    assertLocalQueueOpAllowed(deps, { op: 'reorder', itemId: a.itemId, toIndex: a.toIndex });
    return deps.queue.reorderLocal(a.itemId, a.toIndex);
  });

  ctx.ipc.handle('queue.setCurrent', async (args) => {
    const itemId = (args as { itemId: string | null }).itemId;
    // Capture videoId BEFORE setCurrentLocal — store.setCurrentItem filters the
    // item out of the queue, so a post-call lookup would miss it.
    const sBefore = deps.store.get();
    const item = itemId ? sBefore.queue.find((i) => i.id === itemId) : null;
    assertLocalQueueOpAllowed(deps, { op: 'set-current', itemId });
    await deps.queue.setCurrentLocal(itemId);
    // Host: drive the host's session window to actually load the new video,
    // mirroring track-end behavior. Without this the host's player stays on
    // the previous video while everyone waits for a PLAYER_STATE that never comes.
    if (sBefore.isHost && item) {
      deps.broadcastHostLoad({ videoId: item.videoId });
    }
  });

  ctx.ipc.handle('queue.clear', async () => {
    assertLocalQueueOpAllowed(deps, { op: 'clear' });
    return deps.queue.clearLocal();
  });

  ctx.ipc.handle('permission.set', async (args) => {
    const a = args as { mode: PermissionMode };
    const s = store.get();
    if (!s.isHost) throw new Error('host only');
    store.setPermission(a.mode);
    pushState();
    await deps.realtime.broadcast({
      type: 'PERMISSION_CHANGE',
      payload: { mode: a.mode },
      senderMemberKey: s.myMemberKey,
    });
  });

  ctx.ipc.handle('chat.send', async (args) => {
    const a = args as { text: string };
    const s = deps.store.get();
    if (!s.room) throw new Error('not in session');
    const me = s.members.get(s.myMemberKey);
    if (!me) throw new Error('no member');
    const msg = {
      id: randomUUID(),
      text: a.text,
      from: { memberKey: s.myMemberKey, displayName: me.displayName },
      ts: Date.now(),
    };
    deps.store.addChat(msg);
    pushState();
    // Local-first: keep the sender's message visible even if broadcast fails.
    // Chat is best-effort; unlike queue ops, no rollback needed.
    await deps.realtime.broadcast({ type: 'CHAT', payload: msg });
  });

  ctx.ipc.on('player.broadcastState', (state) => {
    const s = deps.store.get();
    if (!s.isHost) return;
    const ps = state as PlayerState;
    void deps.realtime.broadcast({ type: 'PLAYER_STATE', payload: ps })
      .catch((e) => console.warn('[session-room] PLAYER_STATE broadcast failed', e));
    deps.store.setPlayerState(ps);
    pushState();
  });

  ctx.ipc.on('player.driftCheck', (payload) => {
    const s = deps.store.get();
    if (!s.isHost) return;
    void deps.realtime.broadcast({
      type: 'DRIFT_CHECK',
      payload: payload as { videoId: string; position: number; ts: number },
    }).catch((e) => console.warn('[session-room] DRIFT_CHECK broadcast failed', e));
  });

  ctx.ipc.on('player.trackEnded', () => {
    const s = deps.store.get();
    if (!s.isHost) return;
    if (deps.advancePlayback) {
      void deps.advancePlayback().then((result) => {
        if (result.ok) return;
        broadcastEndedWithoutNext(deps, s.lastPlayerState);
      });
      return;
    }
    // Skip the just-played item — it still lives in queue so the panel can
    // render its "지금 재생" card. setCurrentLocal will remove it once we move
    // on (via setCurrentItem's prev-id filter).
    const next = s.queue.find((i) => i.id !== s.currentItemId);
    if (!next) {
      // Empty queue: broadcast paused state with the last videoId so guests
      // don't receive an empty videoId (which would trigger loadVideoById(''))
      const lps = s.lastPlayerState;
      if (!lps) return; // never started — nothing to do
      void deps.realtime.broadcast({
        type: 'PLAYER_STATE',
        payload: { ...lps, isPlaying: false, position: lps.position, isAd: false, ts: Date.now() },
      }).catch((e) => console.warn('[session-room] track-end empty-queue broadcast failed', e));
      return;
    }
    void deps.queue.setCurrentLocal(next.id).catch((e) =>
      console.warn('[session-room] track-end setCurrent failed', e));
    deps.broadcastHostLoad({ videoId: next.videoId });
  });
}

function assertLocalQueueOpAllowed(deps: IpcDeps, op: QueueOp): void {
  const state = deps.store.get();
  const allowed = canApplyQueueOp({
    op,
    senderMemberKey: state.myMemberKey,
    queue: state.queue,
    senderIsHost: state.isHost,
    permission: state.permission,
  });
  if (!allowed) throw new Error('permission-denied:queue-operation');
}

function broadcastEndedWithoutNext(deps: IpcDeps, state: PlayerState | null): void {
  if (!state) return;
  void deps.realtime.broadcast({
    type: 'PLAYER_STATE',
    payload: { ...state, isPlaying: false, position: state.position, isAd: false, ts: Date.now() },
  }).catch((e) => console.warn('[session-room] track-end empty-queue broadcast failed', e));
}
