import {
  applyPlaybackCommand,
  playbackNavigationAvailable,
  type PlaybackCommand,
  type PlayerDocument,
} from '../../lib/playback/player-control.js';

export async function applyMediaCommand(
  command: PlaybackCommand,
  doc: PlayerDocument = document,
): Promise<boolean> {
  return applyPlaybackCommand(command, doc);
}

export function mediaNavigationAvailable(
  direction: 'previous' | 'next',
  doc: PlayerDocument = document,
): boolean {
  return playbackNavigationAvailable(direction, doc);
}
