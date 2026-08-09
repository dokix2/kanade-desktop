import { createPlugin } from '../../loader/create-plugin.js';
import { setupMediaControlRenderer } from './renderer.js';

export const mediaControlApi = createPlugin({
  name: () => 'media-control-api',
  description: () => 'Local client-independent media control API',
  renderer: { start: (ctx) => setupMediaControlRenderer(ctx) },
});
