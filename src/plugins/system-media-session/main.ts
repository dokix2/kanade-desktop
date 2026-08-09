import type { PlaybackMetadataProvider } from '../../lib/playback/playback-metadata-service.js';
import { createPlugin } from '../../loader/create-plugin.js';
import { SystemMediaSessionBackend } from './backend.js';

export function createSystemMediaSessionMain(metadataProvider: PlaybackMetadataProvider) {
  return createPlugin({
    name: () => 'system-media-session',
    description: () => 'macOS system media controls and Now Playing integration',
    backend: (ctx) => {
      const backend = new SystemMediaSessionBackend(ctx, metadataProvider);
      backend.start();
      return () => backend.stop();
    },
  });
}
