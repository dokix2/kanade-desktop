import type { NativePictureInPictureState } from '../../lib/playback/native-picture-in-picture.js';
import type { ElectronNativePictureInPictureService } from '../../main/native-picture-in-picture-service.js';
import { createPlugin } from '../../loader/create-plugin.js';

export function createNativePictureInPictureMain(
  service: ElectronNativePictureInPictureService,
) {
  return createPlugin({
    name: () => 'native-picture-in-picture',
    description: () => 'macOS native video Picture in Picture',
    backend: (ctx) => {
      const disposeState = ctx.ipc.on('state', (...args) => {
        service.updateState(args[0] as NativePictureInPictureState);
      });
      return () => {
        disposeState();
        service.updateState(service.initial);
      };
    },
  });
}
