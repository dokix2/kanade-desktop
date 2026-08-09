import type { PlaybackCommandResult } from '../../../lib/playback/playback-coordinator.js';
import type { PlaybackCommand } from '../../../lib/playback/player-control.js';
import type { QueueItem } from '../shared/types.js';
import type { SessionStateStore } from './session-state.js';

const PREVIOUS_RESTART_THRESHOLD_SECONDS = 5;

export type SessionPlaybackNavigatorDependencies = Readonly<{
  store: SessionStateStore;
  setCurrentLocal: (itemId: string) => Promise<void>;
  previousLocal: () => Promise<QueueItem | null>;
  loadVideo: (args: { videoId: string }) => void;
  executePlayer: (command: PlaybackCommand) => Promise<PlaybackCommandResult>;
  getPosition: () => number;
}>;

/** Gives next/previous room semantics while delegating all other commands to the owner player. */
export class SessionPlaybackNavigator {
  constructor(private readonly dependencies: SessionPlaybackNavigatorDependencies) {}

  execute(command: PlaybackCommand): Promise<PlaybackCommandResult> {
    if (command.command === 'next') return this.next();
    if (command.command === 'previous') return this.previous();
    return this.dependencies.executePlayer(command);
  }

  async next(): Promise<PlaybackCommandResult> {
    const state = this.dependencies.store.get();
    const next = state.queue.find((item) => item.id !== state.currentItemId);
    if (!next) return { ok: false, error: 'SESSION_QUEUE_NEXT_UNAVAILABLE' };
    await this.dependencies.setCurrentLocal(next.id);
    this.dependencies.loadVideo({ videoId: next.videoId });
    return { ok: true };
  }

  async previous(): Promise<PlaybackCommandResult> {
    if (this.dependencies.getPosition() >= PREVIOUS_RESTART_THRESHOLD_SECONDS) {
      return this.dependencies.executePlayer({ command: 'seek-to', positionSeconds: 0 });
    }
    const previous = await this.dependencies.previousLocal();
    if (!previous) return { ok: false, error: 'SESSION_QUEUE_PREVIOUS_UNAVAILABLE' };
    this.dependencies.loadVideo({ videoId: previous.videoId });
    return { ok: true };
  }
}
