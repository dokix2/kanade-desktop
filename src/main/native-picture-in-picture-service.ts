import type { BrowserWindow } from 'electron';

import type { NativePictureInPictureState } from '../lib/playback/native-picture-in-picture.js';
import { NATIVE_PIP_BRIDGE_KEY, PRELOAD_ISOLATED_WORLD_ID } from '../shared/native-pip-bridge.js';

const INITIAL_STATE: NativePictureInPictureState = Object.freeze({
  active: false,
  available: false,
  youtubeMiniplayer: false,
  reason: 'no-active-video',
});

export interface NativePictureInPictureService {
  readonly current: NativePictureInPictureState;
  setEnabled(enabled: boolean): Promise<NativePictureInPictureState>;
  subscribe(listener: (state: NativePictureInPictureState) => void): () => void;
}

/** Main-process adapter that grants the transient gesture required by video PiP. */
export class ElectronNativePictureInPictureService implements NativePictureInPictureService {
  readonly initial = INITIAL_STATE;
  private state = INITIAL_STATE;
  private readonly listeners = new Set<(state: NativePictureInPictureState) => void>();

  constructor(private readonly getMainWindow: () => BrowserWindow | null) {}

  get current(): NativePictureInPictureState { return this.state; }

  async setEnabled(enabled: boolean): Promise<NativePictureInPictureState> {
    const window = this.getMainWindow();
    if (!window || window.isDestroyed()) {
      throw new Error('The Kanade main window is unavailable.');
    }
    const code = `globalThis[${JSON.stringify(NATIVE_PIP_BRIDGE_KEY)}]?.setEnabled(${enabled})`;
    const result = await window.webContents.executeJavaScriptInIsolatedWorld(
      PRELOAD_ISOLATED_WORLD_ID,
      [{ code }],
      true,
    );
    if (!isNativePictureInPictureState(result)) {
      throw new Error('The native Picture in Picture preload bridge is unavailable.');
    }
    this.updateState(result);
    return result;
  }

  updateState(state: NativePictureInPictureState): void {
    if (!isNativePictureInPictureState(state) || sameState(this.state, state)) return;
    this.state = Object.freeze({ ...state });
    for (const listener of this.listeners) listener(this.state);
  }

  subscribe(listener: (state: NativePictureInPictureState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }
}

function sameState(
  left: NativePictureInPictureState,
  right: NativePictureInPictureState,
): boolean {
  return left.active === right.active
    && left.available === right.available
    && left.youtubeMiniplayer === right.youtubeMiniplayer
    && left.reason === right.reason;
}

function isNativePictureInPictureState(value: unknown): value is NativePictureInPictureState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Record<string, unknown>;
  return typeof state.active === 'boolean'
    && typeof state.available === 'boolean'
    && typeof state.youtubeMiniplayer === 'boolean'
    && (state.reason === null || [
      'unsupported',
      'no-active-video',
      'video-not-ready',
      'disabled-by-video',
      'request-failed',
    ].includes(String(state.reason)));
}
