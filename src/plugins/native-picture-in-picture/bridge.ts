import type {
  NativePictureInPictureController,
  NativePictureInPictureState,
} from '../../lib/playback/native-picture-in-picture.js';
import { NATIVE_PIP_BRIDGE_KEY } from '../../shared/native-pip-bridge.js';

type BridgeTarget = Record<string, unknown>;

type NativePictureInPictureBridge = Readonly<{
  setEnabled(enabled: boolean): Promise<NativePictureInPictureState>;
}>;

export function installNativePictureInPictureBridge(
  target: BridgeTarget,
  controller: NativePictureInPictureController,
  publish: (state: NativePictureInPictureState) => void,
): () => void {
  const bridge: NativePictureInPictureBridge = Object.freeze({
    setEnabled: async (enabled) => {
      const state = await controller.setEnabled(enabled);
      publish(state);
      return state;
    },
  });
  Object.defineProperty(target, NATIVE_PIP_BRIDGE_KEY, {
    value: bridge,
    configurable: true,
  });
  return () => {
    if (target[NATIVE_PIP_BRIDGE_KEY] === bridge) delete target[NATIVE_PIP_BRIDGE_KEY];
  };
}
