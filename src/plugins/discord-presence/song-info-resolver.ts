// Compatibility entry point for the Discord plugin. Resolution is owned by
// the playback domain so every media consumer can share identical semantics.
export { resolvePlaybackMetadata as resolveSongInfo } from '../../lib/playback/playback-metadata-resolver.js';
