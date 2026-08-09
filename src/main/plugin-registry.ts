import type { PluginDef } from '../types/plugins.js';
import { relationOverlayMain } from '../plugins/relation-overlay/main.js';
import { adminVideoMain } from '../plugins/admin-video/main.js';
import { adminChannelMain } from '../plugins/admin-channel/main.js';
import { createDiscordPresenceMain } from '../plugins/discord-presence/main.js';
import { createSessionRoomMain } from '../plugins/session-room/main.js';
import { createMediaControlApiMain } from '../plugins/media-control-api/main.js';
import type { MediaControlIntegrations } from '../plugins/media-control-api/backend.js';
import type { PlaybackMetadataProvider } from '../lib/playback/playback-metadata-service.js';
import { createSystemMediaSessionMain } from '../plugins/system-media-session/main.js';
import { createNativePictureInPictureMain } from '../plugins/native-picture-in-picture/main.js';
import type { ElectronNativePictureInPictureService } from './native-picture-in-picture-service.js';
import type { PlaybackCoordinatorService } from './playback-coordinator-service.js';

export interface MainPluginRegistryOptions {
  onSessionActiveChange: (active: boolean) => void;
  mediaIntegrations: MediaControlIntegrations;
  playbackMetadata: PlaybackMetadataProvider;
  nativePictureInPicture: ElectronNativePictureInPictureService;
  playbackCoordinator: PlaybackCoordinatorService;
}

export function createMainPluginRegistry(options: MainPluginRegistryOptions): Record<string, PluginDef> {
  return {
    'relation-overlay': relationOverlayMain,
    'admin-video': adminVideoMain,
    'admin-channel': adminChannelMain,
    'discord-presence': createDiscordPresenceMain(
      options.playbackMetadata,
      options.playbackCoordinator,
    ),
    'session-room': createSessionRoomMain({
      onSessionActiveChange: options.onSessionActiveChange,
      onSessionWindowCreated: (window, roomCode) => {
        options.playbackCoordinator.registerWindow(window, { role: 'session', roomCode });
        options.playbackCoordinator.activateWindow(window.webContents.id);
      },
      playbackCoordinator: options.playbackCoordinator,
      playbackMetadata: options.playbackMetadata,
    }),
    'media-control-api': createMediaControlApiMain(
      options.mediaIntegrations,
      options.playbackMetadata,
      options.playbackCoordinator,
    ),
    'system-media-session': createSystemMediaSessionMain(options.playbackMetadata),
    'native-picture-in-picture': createNativePictureInPictureMain(
      options.nativePictureInPicture,
      options.playbackCoordinator,
    ),
  };
}
