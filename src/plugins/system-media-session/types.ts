import type {
  PlaybackMetadataInput,
  ResolvedPlaybackMetadata,
} from '../../lib/playback/playback-metadata-resolver.js';

export type SystemMetadataRequest = Readonly<{
  requestId: string;
  input: PlaybackMetadataInput;
}>;

export type SystemMetadataResponse = Readonly<{
  requestId: string;
  videoId: string;
  uiLang: string;
  metadata: ResolvedPlaybackMetadata;
}>;

export type MetadataInvalidation = Readonly<{
  all?: boolean;
  videoId?: string;
}>;
