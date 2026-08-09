import { createPlugin } from '../../loader/create-plugin.js';
import { setupBackend, stopBackend } from './backend.js';
import type { PlaybackMetadataProvider } from '../../lib/playback/playback-metadata-service.js';
import type { PlaybackCoordinatorService } from '../../main/playback-coordinator-service.js';

// Backend-only entry. Imported by src/index.ts (Main Process) so the
// renderer module — which imports ipcRenderer — is never loaded into the
// main bundle. Matches the relation-overlay/main.ts pattern.
export function createDiscordPresenceMain(
  metadataProvider?: PlaybackMetadataProvider,
  playbackCoordinator?: PlaybackCoordinatorService,
) {
  return createPlugin({
    name: () => 'discord-presence',
    description: () => 'Discord Rich Presence for YouTube playback',
    backend: {
      start: (ctx) => setupBackend(ctx, metadataProvider, playbackCoordinator),
      stop: () => stopBackend(),
    },
  });
}

export const discordPresenceMain = createDiscordPresenceMain();
