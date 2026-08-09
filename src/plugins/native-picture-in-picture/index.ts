import { createPlugin } from '../../loader/create-plugin.js';
import { setupNativePictureInPictureRenderer } from './renderer.js';

export const nativePictureInPicture = createPlugin({
  name: () => 'native-picture-in-picture',
  description: () => 'macOS native video Picture in Picture',
  renderer: { start: (ctx) => setupNativePictureInPictureRenderer(ctx) },
});
