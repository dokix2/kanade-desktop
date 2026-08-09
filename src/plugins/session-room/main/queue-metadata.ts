import type { Locale } from '../../../i18n/index.js';
import type { PlaybackMetadataProvider } from '../../../lib/playback/playback-metadata-service.js';

export type QueueMetadataInput = Readonly<{
  videoId: string;
  videoTitle: string;
  channelName: string;
  videoDuration: number;
  uiLang: Locale;
}>;

export async function resolveQueueMetadata(
  provider: PlaybackMetadataProvider,
  input: QueueMetadataInput,
): Promise<Omit<QueueMetadataInput, 'uiLang'>> {
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(input.videoId)}`;
  const metadata = await provider.resolve({
    videoId: input.videoId,
    url,
    uiLang: input.uiLang,
    domTitle: input.videoTitle,
    domChannel: input.channelName,
    channelId: null,
    channelUrl: null,
  });
  return {
    videoId: input.videoId,
    videoTitle: metadata.title || input.videoTitle,
    channelName: metadata.channel.name || input.channelName,
    videoDuration: input.videoDuration,
  };
}
