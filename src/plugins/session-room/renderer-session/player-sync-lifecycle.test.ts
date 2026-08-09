// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RendererContext } from '../../../types/plugins.js';
import { setupGuestPlayerSync } from './player-sync-guest.js';
import { setupHostPlayerSync } from './player-sync-host.js';

vi.mock('./ad-detector.js', () => ({
  observeAdState: () => vi.fn(),
}));

function createContext() {
  const disposeIpc = vi.fn();
  const context: RendererContext = {
    ipc: {
      send: vi.fn(),
      invoke: vi.fn().mockResolvedValue({ lastPlayerState: null, isHost: false }),
      on: vi.fn().mockReturnValue(disposeIpc),
    },
  };
  return { context, disposeIpc };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('player sync lifecycle', () => {
  it('host removes every global listener when disposed', () => {
    const { context } = createContext();
    const removeDocument = vi.spyOn(document, 'removeEventListener');
    const removeWindow = vi.spyOn(window, 'removeEventListener');

    const dispose = setupHostPlayerSync(context, () => true);
    dispose();

    expect(removeDocument).toHaveBeenCalledWith('yt-navigate-finish', expect.any(Function));
    expect(removeWindow).toHaveBeenCalledWith('load', expect.any(Function));
  });

  it('guest removes global and IPC listeners when disposed', () => {
    const { context, disposeIpc } = createContext();
    const removeDocument = vi.spyOn(document, 'removeEventListener');
    const removeWindow = vi.spyOn(window, 'removeEventListener');

    const dispose = setupGuestPlayerSync(context, () => false);
    dispose();

    expect(disposeIpc).toHaveBeenCalledOnce();
    expect(removeDocument).toHaveBeenCalledWith('yt-navigate-finish', expect.any(Function));
    expect(removeWindow).toHaveBeenCalledWith('load', expect.any(Function));
  });
});
