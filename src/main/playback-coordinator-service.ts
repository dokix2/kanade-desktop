import {
  PlaybackCoordinator,
  type CanonicalPlayback,
  type PlaybackCommandRequest,
  type PlaybackCommandResult,
  type PlaybackSource,
} from '../lib/playback/playback-coordinator.js';
import type { PlaybackObservation } from '../lib/playback/playback-observation.js';
import { isPlaybackCommand, type PlaybackCommand } from '../lib/playback/player-control.js';
import { PLAYBACK_IPC } from '../shared/playback-ipc.js';

const COMMAND_TIMEOUT_MS = 2_000;

type IpcEventLike = Readonly<{
  sender: Readonly<{
    id: number;
    send?: (channel: string, payload: unknown) => void;
  }>;
}>;
type IpcListener = (event: IpcEventLike, payload: unknown) => void;

export interface PlaybackIpcMainLike {
  on(channel: string, listener: IpcListener): unknown;
  removeListener(channel: string, listener: IpcListener): unknown;
}

export interface PlaybackWebContentsLike {
  readonly id: number;
  send(channel: string, payload: unknown): void;
  isDestroyed(): boolean;
}

export interface PlaybackWindowLike {
  readonly webContents: PlaybackWebContentsLike;
  on(event: 'closed', listener: () => void): unknown;
  removeListener(event: 'closed', listener: () => void): unknown;
}

type PendingCommand = {
  sourceId: number;
  resolve: (result: PlaybackCommandResult) => void;
  timeout: ReturnType<typeof setTimeout>;
};

type RegisteredWindow = {
  window: PlaybackWindowLike;
  disposeCore: () => void;
  onClosed: () => void;
  publicationId: string | null;
  retiredPublicationIds: Set<string>;
};

export type PlaybackCommandGate = (
  command: PlaybackCommand,
) => PlaybackCommandResult | null | Promise<PlaybackCommandResult | null>;

export class PlaybackCoordinatorService {
  private readonly coordinator = new PlaybackCoordinator<PlaybackObservation, PlaybackCommand>();
  private readonly windows = new Map<number, RegisteredWindow>();
  private readonly pendingCommands = new Map<string, PendingCommand>();
  private readonly disposeOwnerSubscription: () => void;
  private lastNotifiedOwnerId: number | null = null;
  private commandGate: PlaybackCommandGate | null = null;

  constructor(
    private readonly ipcMain: PlaybackIpcMainLike,
    private readonly commandTimeoutMs = COMMAND_TIMEOUT_MS,
  ) {
    ipcMain.on(PLAYBACK_IPC.state, this.onState);
    ipcMain.on(PLAYBACK_IPC.commandResult, this.onCommandResult);
    ipcMain.on(PLAYBACK_IPC.userCommand, this.onUserCommand);
    this.disposeOwnerSubscription = this.coordinator.subscribe(({ owner }) => {
      const ownerId = owner?.id ?? null;
      if (ownerId === this.lastNotifiedOwnerId) return;
      this.lastNotifiedOwnerId = ownerId;
      this.notifyOwnership();
    });
  }

  get current(): CanonicalPlayback<PlaybackObservation> { return this.coordinator.current; }
  get owner(): PlaybackSource | null { return this.coordinator.owner; }
  get pendingOwner(): PlaybackSource | null { return this.coordinator.pendingOwner; }

  get ownerWindow(): PlaybackWindowLike | null {
    const ownerId = this.coordinator.owner?.id;
    return ownerId === undefined ? null : this.windows.get(ownerId)?.window ?? null;
  }

  registerWindow(window: PlaybackWindowLike, source: Omit<PlaybackSource, 'id'>): () => void {
    const sourceId = window.webContents.id;
    this.unregisterWindow(sourceId);
    const descriptor: PlaybackSource = { ...source, id: sourceId };
    const disposeCore = this.coordinator.register(
      descriptor,
      (request) => this.sendCommand(window.webContents, request),
    );
    const onClosed = () => this.unregisterWindow(sourceId);
    window.on('closed', onClosed);
    this.windows.set(sourceId, {
      window,
      disposeCore,
      onClosed,
      publicationId: null,
      retiredPublicationIds: new Set(),
    });
    this.sendOwnership(window.webContents);
    return () => this.unregisterWindow(sourceId);
  }

  activateWindow(sourceId: number): void {
    this.coordinator.requestOwner(sourceId);
  }

  publish(sourceId: number, sequence: number, state: PlaybackObservation | null): boolean {
    return this.coordinator.publish({ sourceId, sequence, state });
  }

  async execute(command: PlaybackCommand): Promise<PlaybackCommandResult> {
    const gated = await this.commandGate?.(command);
    if (gated) return gated;
    return this.executeAuthoritative(command);
  }

  executeAuthoritative(command: PlaybackCommand): Promise<PlaybackCommandResult> {
    return this.coordinator.execute(command);
  }

  setCommandGate(gate: PlaybackCommandGate | null): () => void {
    this.commandGate = gate;
    return () => {
      if (this.commandGate === gate) this.commandGate = null;
    };
  }

  subscribe(listener: (current: CanonicalPlayback<PlaybackObservation>) => void): () => void {
    return this.coordinator.subscribe(listener);
  }

  dispose(): void {
    this.ipcMain.removeListener(PLAYBACK_IPC.state, this.onState);
    this.ipcMain.removeListener(PLAYBACK_IPC.commandResult, this.onCommandResult);
    this.ipcMain.removeListener(PLAYBACK_IPC.userCommand, this.onUserCommand);
    this.disposeOwnerSubscription();
    this.commandGate = null;
    for (const sourceId of [...this.windows.keys()]) this.unregisterWindow(sourceId);
    for (const [requestId, pending] of this.pendingCommands) {
      clearTimeout(pending.timeout);
      pending.resolve({ ok: false, error: 'PLAYBACK_COORDINATOR_STOPPED' });
      this.pendingCommands.delete(requestId);
    }
  }

  private readonly onState: IpcListener = (event, payload) => {
    if (!isStatePublication(payload)) return;
    const registered = this.windows.get(event.sender.id);
    if (!registered) return;
    if (registered.publicationId !== payload.publicationId) {
      if (registered.retiredPublicationIds.has(payload.publicationId)) return;
      if (registered.publicationId !== null) {
        registered.retiredPublicationIds.add(registered.publicationId);
        this.coordinator.beginSourceGeneration(event.sender.id);
      }
      registered.publicationId = payload.publicationId;
      // A full navigation replaces the renderer document and all of its IPC
      // listeners while preserving the BrowserWindow/webContents id. Reaffirm
      // ownership for the new preload even when the logical owner did not
      // change (guest catch-up and queue navigation both use loadURL).
      this.sendOwnership(registered.window.webContents);
    }
    this.publish(event.sender.id, payload.sequence, payload.state);
  };

  private readonly onCommandResult: IpcListener = (event, payload) => {
    if (!isCommandResult(payload)) return;
    const pending = this.pendingCommands.get(payload.requestId);
    if (!pending || pending.sourceId !== event.sender.id) return;
    this.pendingCommands.delete(payload.requestId);
    clearTimeout(pending.timeout);
    pending.resolve(payload.ok
      ? { ok: true }
      : { ok: false, error: payload.error || 'PLAYBACK_COMMAND_FAILED' });
  };

  private readonly onUserCommand: IpcListener = (event, payload) => {
    if (!isUserCommandRequest(payload) || !event.sender.send) return;
    const reply = (result: PlaybackCommandResult) => event.sender.send!(
      PLAYBACK_IPC.userCommandResult,
      { requestId: payload.requestId, ...result },
    );
    if (this.coordinator.owner?.id !== event.sender.id) {
      reply({ ok: false, error: 'PLAYBACK_SOURCE_NOT_OWNER' });
      return;
    }
    void this.execute(payload.command).then(reply);
  };

  private sendCommand(
    webContents: PlaybackWebContentsLike,
    request: PlaybackCommandRequest<PlaybackCommand>,
  ): Promise<PlaybackCommandResult> {
    if (webContents.isDestroyed()) {
      return Promise.resolve({ ok: false, error: 'PLAYBACK_OWNER_UNAVAILABLE' });
    }
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.pendingCommands.delete(request.requestId);
        resolve({ ok: false, error: 'PLAYBACK_COMMAND_TIMEOUT' });
      }, this.commandTimeoutMs);
      this.pendingCommands.set(request.requestId, {
        sourceId: webContents.id,
        resolve,
        timeout,
      });
      webContents.send(PLAYBACK_IPC.command, request);
    });
  }

  private unregisterWindow(sourceId: number): void {
    const registered = this.windows.get(sourceId);
    if (!registered) return;
    this.windows.delete(sourceId);
    registered.window.removeListener('closed', registered.onClosed);
    registered.disposeCore();
    for (const [requestId, pending] of this.pendingCommands) {
      if (pending.sourceId !== sourceId) continue;
      clearTimeout(pending.timeout);
      pending.resolve({ ok: false, error: 'PLAYBACK_OWNER_UNAVAILABLE' });
      this.pendingCommands.delete(requestId);
    }
  }

  private notifyOwnership(): void {
    for (const { window } of this.windows.values()) this.sendOwnership(window.webContents);
  }

  private sendOwnership(webContents: PlaybackWebContentsLike): void {
    if (webContents.isDestroyed()) return;
    webContents.send(PLAYBACK_IPC.ownership, {
      active: this.coordinator.owner?.id === webContents.id,
      owner: this.coordinator.owner,
    });
  }
}

function isStatePublication(value: unknown): value is {
  publicationId: string;
  sequence: number;
  state: PlaybackObservation | null;
} {
  if (!value || typeof value !== 'object') return false;
  const publication = value as Record<string, unknown>;
  const sequence = publication.sequence;
  return typeof publication.publicationId === 'string'
    && publication.publicationId.length > 0
    && publication.publicationId.length <= 128
    && typeof sequence === 'number'
    && Number.isSafeInteger(sequence)
    && sequence >= 0
    && (publication.state === null || typeof publication.state === 'object');
}

function isCommandResult(value: unknown): value is {
  requestId: string;
  ok: boolean;
  error?: string;
} {
  if (!value || typeof value !== 'object') return false;
  const result = value as Record<string, unknown>;
  return typeof result.requestId === 'string'
    && typeof result.ok === 'boolean'
    && (result.error === undefined || typeof result.error === 'string');
}

function isUserCommandRequest(value: unknown): value is {
  requestId: string;
  command: PlaybackCommand;
} {
  if (!value || typeof value !== 'object') return false;
  const request = value as Record<string, unknown>;
  if (typeof request.requestId !== 'string' || !request.command || typeof request.command !== 'object') {
    return false;
  }
  return isPlaybackCommand(request.command);
}
