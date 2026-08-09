// Backward-compatible names for the Discord resolver. Playback metadata now
// lives in the shared YouTube layer so every consumer observes the same player.
export {
  extractPlaybackArtist as extractDomChannel,
  extractPlaybackTitle as extractDomTitle,
  getPlaybackVideoId as getPlayerVideoId,
} from '../../lib/youtube-dom/playback-metadata.js';
