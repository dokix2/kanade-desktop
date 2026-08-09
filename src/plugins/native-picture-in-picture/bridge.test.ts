import { describe, expect, it, vi } from 'vitest';

import type { NativePictureInPictureController } from '../../lib/playback/native-picture-in-picture.js';
import { NATIVE_PIP_BRIDGE_KEY } from '../../shared/native-pip-bridge.js';
import { installNativePictureInPictureBridge } from './bridge.js';

describe('native PiP isolated-world bridge', () => {
  it('publishes confirmed state and removes only its own bridge on cleanup', async () => {
    const target: Record<string, unknown> = {};
    const confirmed = {
      active: true,
      available: true,
      youtubeMiniplayer: false,
      reason: null,
    };
    const controller = {
      setEnabled: vi.fn(async () => confirmed),
    } as unknown as NativePictureInPictureController;
    const publish = vi.fn();
    const cleanup = installNativePictureInPictureBridge(target, controller, publish);

    const bridge = target[NATIVE_PIP_BRIDGE_KEY] as { setEnabled: (enabled: boolean) => Promise<unknown> };
    await expect(bridge.setEnabled(true)).resolves.toEqual(confirmed);
    expect(controller.setEnabled).toHaveBeenCalledWith(true);
    expect(publish).toHaveBeenCalledWith(confirmed);

    cleanup();
    expect(target[NATIVE_PIP_BRIDGE_KEY]).toBeUndefined();
  });
});
