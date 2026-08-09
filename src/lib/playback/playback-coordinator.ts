export type PlaybackSourceRole = 'browse' | 'session';

export type PlaybackSource = Readonly<{
  id: number;
  role: PlaybackSourceRole;
  roomCode?: string;
}>;

export type PlaybackPublication<State> = Readonly<{
  sourceId: number;
  sequence: number;
  state: State | null;
}>;

export type PlaybackCommandRequest<Command> = Readonly<{
  requestId: string;
  command: Command;
  owner: PlaybackSource;
}>;

export type PlaybackCommandResult = Readonly<{
  ok: boolean;
  error?: string;
}>;

export type PlaybackCommandExecutor<Command> = (
  request: PlaybackCommandRequest<Command>,
) => Promise<PlaybackCommandResult> | PlaybackCommandResult;

export type CanonicalPlayback<State> = Readonly<{
  owner: PlaybackSource | null;
  state: State | null;
  revision: number;
}>;

type RegisteredSource<State, Command> = {
  descriptor: PlaybackSource;
  execute: PlaybackCommandExecutor<Command>;
  sequence: number;
  hasPublished: boolean;
  state: State | null;
};

type PlaybackListener<State> = (current: CanonicalPlayback<State>) => void;

export interface PlaybackCoordinatorPort<State, Command> {
  readonly current: CanonicalPlayback<State>;
  execute(command: Command): Promise<PlaybackCommandResult>;
  subscribe(listener: PlaybackListener<State>): () => void;
}

/**
 * Pure owner-selection core for multi-window playback.
 *
 * A requested owner does not become active until it has published at least one
 * state. This keeps state and command routing on the old owner during a window
 * hand-off, then switches both atomically when the new renderer is ready.
 */
export class PlaybackCoordinator<State, Command> {
  private readonly sources = new Map<number, RegisteredSource<State, Command>>();
  private readonly listeners = new Set<PlaybackListener<State>>();
  private ownerId: number | null = null;
  private pendingOwnerId: number | null = null;
  private revision = 0;
  private state: State | null = null;
  private nextRequestId = 0;

  get owner(): PlaybackSource | null {
    return this.sourceDescriptor(this.ownerId);
  }

  get pendingOwner(): PlaybackSource | null {
    return this.sourceDescriptor(this.pendingOwnerId);
  }

  get current(): CanonicalPlayback<State> {
    return Object.freeze({ owner: this.owner, state: this.state, revision: this.revision });
  }

  register(source: PlaybackSource, execute: PlaybackCommandExecutor<Command>): () => void {
    const existing = this.sources.get(source.id);
    this.sources.set(source.id, existing
      ? { ...existing, descriptor: Object.freeze({ ...source }), execute }
      : {
          descriptor: Object.freeze({ ...source }),
          execute,
          sequence: -1,
          hasPublished: false,
          state: null,
        });
    return () => this.unregister(source.id);
  }

  unregister(sourceId: number): void {
    const wasOwner = this.ownerId === sourceId;
    const wasPending = this.pendingOwnerId === sourceId;
    if (!this.sources.delete(sourceId)) return;
    if (wasPending) this.pendingOwnerId = null;
    if (!wasOwner) return;

    this.ownerId = null;
    const fallback = this.readySources().find((source) => source.descriptor.role === 'browse')
      ?? this.readySources()[0];
    if (fallback) this.activate(fallback.descriptor.id);
    else {
      this.state = null;
      this.revision += 1;
      this.emit();
    }
  }

  /**
   * Resets renderer-local ordering when the same BrowserWindow loads a new
   * document. The canonical owner/state stay intact until that document's
   * first publication arrives, so navigation never exposes a transient empty
   * playback state.
   */
  beginSourceGeneration(sourceId: number): void {
    const source = this.sources.get(sourceId);
    if (!source) return;
    source.sequence = -1;
    source.hasPublished = false;
    source.state = null;
  }

  requestOwner(sourceId: number): void {
    const source = this.sources.get(sourceId);
    if (!source) throw new Error(`Playback source ${sourceId} is not registered.`);
    if (this.ownerId === sourceId) {
      this.pendingOwnerId = null;
      return;
    }
    if (source.hasPublished) this.activate(sourceId);
    else this.pendingOwnerId = sourceId;
  }

  publish(publication: PlaybackPublication<State>): boolean {
    const source = this.sources.get(publication.sourceId);
    if (!source || publication.sequence <= source.sequence) return false;

    source.sequence = publication.sequence;
    source.hasPublished = true;
    source.state = publication.state;

    if (this.pendingOwnerId === publication.sourceId) {
      this.activate(publication.sourceId);
      return true;
    }
    if (this.ownerId !== publication.sourceId) return false;

    this.state = publication.state;
    this.revision += 1;
    this.emit();
    return true;
  }

  async execute(command: Command): Promise<PlaybackCommandResult> {
    const owner = this.owner;
    if (!owner) return { ok: false, error: 'PLAYBACK_OWNER_UNAVAILABLE' };
    const source = this.sources.get(owner.id);
    if (!source) return { ok: false, error: 'PLAYBACK_OWNER_UNAVAILABLE' };
    const request: PlaybackCommandRequest<Command> = {
      requestId: `playback-${++this.nextRequestId}`,
      command,
      owner,
    };
    try {
      return await source.execute(request);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  subscribe(listener: PlaybackListener<State>): () => void {
    this.listeners.add(listener);
    listener(this.current);
    return () => this.listeners.delete(listener);
  }

  private activate(sourceId: number): void {
    const source = this.sources.get(sourceId);
    if (!source || !source.hasPublished) return;
    this.ownerId = sourceId;
    this.pendingOwnerId = null;
    this.state = source.state;
    this.revision += 1;
    this.emit();
  }

  private readySources(): Array<RegisteredSource<State, Command>> {
    return [...this.sources.values()].filter((source) => source.hasPublished);
  }

  private sourceDescriptor(sourceId: number | null): PlaybackSource | null {
    if (sourceId === null) return null;
    return this.sources.get(sourceId)?.descriptor ?? null;
  }

  private emit(): void {
    const current = this.current;
    for (const listener of this.listeners) listener(current);
  }
}
