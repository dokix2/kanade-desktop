import type { NativePictureInPictureState } from '../../lib/playback/native-picture-in-picture.js';
import type { ElectronNativePictureInPictureService } from '../../main/native-picture-in-picture-service.js';
import { createPlugin } from '../../loader/create-plugin.js';
import type { PlaybackCoordinatorService } from '../../main/playback-coordinator-service.js';

export function createNativePictureInPictureMain(
  service: ElectronNativePictureInPictureService,
  playbackCoordinator?: PlaybackCoordinatorService,
) {
  return createPlugin({
    name: () => 'native-picture-in-picture',
    description: () => 'macOS native video Picture in Picture',
    backend: (ctx) => {
      const disposeState = ctx.ipc.onFromRenderer
        ? ctx.ipc.onFromRenderer('state', (source, ...args) => {
            if (playbackCoordinator?.owner?.id !== source.id) return;
            service.updateState(args[0] as NativePictureInPictureState);
          })
        : ctx.ipc.on('state', (...args) => {
            service.updateState(args[0] as NativePictureInPictureState);
          });
      return () => {
        disposeState();
        service.updateState(service.initial);
      };
    },
  });
}
