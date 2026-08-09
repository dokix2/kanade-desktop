import {
  resolvePlaybackMetadata,
  type PlaybackMetadataInput,
  type PlaybackTitleLanguage,
  type ResolvedPlaybackMetadata,
} from './playback-metadata-resolver.js';

const MAX_CACHE_ENTRIES = 50;

export interface PlaybackMetadataProvider {
  resolve(snapshot: PlaybackMetadataInput): Promise<ResolvedPlaybackMetadata>;
  invalidate(videoId: string): void;
  invalidateAll(): void;
}

export type PlaybackMetadataServiceOptions = Readonly<{
  getApiBase: () => string;
  getTitleLanguage: () => PlaybackTitleLanguage;
  resolve?: typeof resolvePlaybackMetadata;
}>;

type CacheEntry = Readonly<{
  videoId: string;
  metadata: ResolvedPlaybackMetadata;
}>;

type PendingEntry = Readonly<{
  videoId: string;
  generation: number;
  promise: Promise<ResolvedPlaybackMetadata>;
}>;

/** Shared, consumer-independent metadata cache and request deduplicator. */
export class PlaybackMetadataService implements PlaybackMetadataProvider {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly pending = new Map<string, PendingEntry>();
  private generation = 0;

  constructor(private readonly options: PlaybackMetadataServiceOptions) {}

  async resolve(snapshot: PlaybackMetadataInput): Promise<ResolvedPlaybackMetadata> {
    const apiBase = this.options.getApiBase();
    const titleLanguage = this.options.getTitleLanguage();
    const key = cacheKey(snapshot, apiBase, titleLanguage);
    const cached = this.cache.get(key)?.metadata;
    if (cached) {
      const refreshed = refreshFallback(cached, snapshot);
      if (refreshed !== cached) this.cache.set(key, { videoId: snapshot.videoId, metadata: refreshed });
      return refreshed;
    }
    const existing = this.pending.get(key);
    if (existing) return existing.promise;

    const generation = this.generation;
    const resolver = this.options.resolve ?? resolvePlaybackMetadata;
    const promise = resolver(snapshot, apiBase, titleLanguage).then((metadata) => {
      const active = this.pending.get(key);
      if (active?.promise === promise) this.pending.delete(key);
      if (this.generation === generation) this.store(key, snapshot.videoId, metadata);
      return metadata;
    }, (error) => {
      const active = this.pending.get(key);
      if (active?.promise === promise) this.pending.delete(key);
      throw error;
    });
    this.pending.set(key, { videoId: snapshot.videoId, generation, promise });
    return promise;
  }

  invalidate(videoId: string): void {
    this.generation += 1;
    for (const [key, entry] of this.cache) {
      if (entry.videoId === videoId) this.cache.delete(key);
    }
    for (const [key, entry] of this.pending) {
      if (entry.videoId === videoId) this.pending.delete(key);
    }
  }

  invalidateAll(): void {
    this.generation += 1;
    this.cache.clear();
    this.pending.clear();
  }

  private store(key: string, videoId: string, metadata: ResolvedPlaybackMetadata): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, { videoId, metadata });
  }
}

function cacheKey(
  snapshot: PlaybackMetadataInput,
  apiBase: string,
  titleLanguage: PlaybackTitleLanguage,
): string {
  return JSON.stringify([apiBase, snapshot.videoId, snapshot.uiLang, titleLanguage]);
}

function refreshFallback(
  metadata: ResolvedPlaybackMetadata,
  snapshot: PlaybackMetadataInput,
): ResolvedPlaybackMetadata {
  if (metadata.kind !== 'fallback') return metadata;
  const externalId = snapshot.channelId ?? null;
  const title = snapshot.domTitle || 'YouTube';
  const artists = snapshot.domChannel || 'YouTube';
  const channelUrl = snapshot.channelUrl ?? (externalId
    ? `https://www.youtube.com/channel/${encodeURIComponent(externalId)}`
    : null);
  if (
    metadata.title === title
    && metadata.artists === artists
    && metadata.channel.externalId === externalId
    && metadata.channel.name === artists
    && metadata.channel.url === channelUrl
    && metadata.videoUrl === snapshot.url
  ) return metadata;
  return {
    ...metadata,
    title,
    artists,
    channel: {
      externalId,
      name: artists,
      url: channelUrl,
    },
    videoUrl: snapshot.url,
  };
}
