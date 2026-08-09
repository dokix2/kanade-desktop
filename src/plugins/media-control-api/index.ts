import { createPlugin } from '../../loader/create-plugin.js';
import { setupMediaControlContextRenderer } from './renderer.js';

export const mediaControlApi = createPlugin({
  name: () => 'media-control-api',
  description: () => 'Local client-independent media control API',
  renderer: { start: (ctx) => setupMediaControlContextRenderer(ctx) },
});
