import { app } from 'electron';
import { join } from 'node:path';

import { createPlugin } from '../../loader/create-plugin.js';
import {
  setupMediaControlBackend,
  stopMediaControlBackend,
  type MediaControlIntegrations,
} from './backend.js';
import type { PlaybackMetadataProvider } from '../../lib/playback/playback-metadata-service.js';
import type { PlaybackCoordinatorService } from '../../main/playback-coordinator-service.js';

export function createMediaControlApiMain(
  integrations: MediaControlIntegrations,
  metadataProvider?: PlaybackMetadataProvider,
  playbackCoordinator?: PlaybackCoordinatorService,
) {
  return createPlugin({
    name: () => 'media-control-api',
    description: () => 'Local client-independent media control API',
    backend: {
      start: (ctx) => setupMediaControlBackend(
        ctx,
        join(app.getPath('userData'), 'media-control.sock'),
        integrations,
        metadataProvider,
        playbackCoordinator,
      ),
      stop: () => stopMediaControlBackend(),
    },
  });
}
