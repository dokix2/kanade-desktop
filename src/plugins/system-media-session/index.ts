import { createPlugin } from '../../loader/create-plugin.js';
import { setupSystemMediaSessionRenderer } from './renderer.js';

export const systemMediaSession = createPlugin({
  name: () => 'system-media-session',
  description: () => 'macOS system media controls and Now Playing integration',
  renderer: { start: (ctx) => setupSystemMediaSessionRenderer(ctx) },
});
