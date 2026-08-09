import { formatWithOriginal, pickMainTitle, pickTitle } from '../../shared/title-utils.js';

export type PlaybackMetadataInput = Readonly<{
  videoId: string;
  url: string;
  uiLang: string;
  domTitle: string;
  domChannel: string | null;
  channelId?: string | null;
  channelUrl?: string | null;
}>;

export type PlaybackTitleLanguage = 'uilang' | 'main';

export type ResolvedArtistCredit = Readonly<{
  publicId: string;
  name: string;
  originalName: string;
  role: string | null;
}>;

export type ResolvedPlaybackChannel = Readonly<{
  externalId: string | null;
  name: string;
  url: string | null;
}>;

type ResolvedPlaybackMetadataBase = Readonly<{
  title: string;
  canonicalTitle: string | null;
  artists: string;
  artistCredits: readonly ResolvedArtistCredit[];
  channel: ResolvedPlaybackChannel;
  originUrl: string | null;
  thumbnailUrl: string;
  videoUrl: string;
}>;

export type ResolvedPlaybackMetadata =
  | (ResolvedPlaybackMetadataBase & Readonly<{ kind: 'db'; originUrl: string | null }>)
  | (ResolvedPlaybackMetadataBase & Readonly<{ kind: 'fallback'; originUrl: null }>);

interface ApiArtist {
  artistPublicId: string;
  name: string;
  originalName: string;
  role: string | null;
  isPublic: boolean;
}

interface ApiWork {
  publicId: string;
  titles: { language: string; title: string; isMain: boolean }[];
  creators: ApiArtist[];
}

interface ApiRecording {
  publicId: string;
  isOrigin: boolean;
  titles: { language: string; title: string; isMain: boolean }[];
  artists: ApiArtist[];
  work: ApiWork;
  isMainVideo: boolean;
}

interface VideoResponseBody {
  data: {
    video: { platform: string; externalId: string };
    recordings: ApiRecording[];
  };
}

interface RecordingListBody {
  data: {
    publicId: string;
    mainVideo: { platform: string; externalId: string } | null;
  }[];
  seed: number;
  nextOffset: number | null;
}

/**
 * Resolves playback presentation metadata independently of any consumer such
 * as Discord, Stream Deck, or the macOS media session.
 */
export async function resolvePlaybackMetadata(
  snapshot: PlaybackMetadataInput,
  apiBase: string,
  titleLanguage: PlaybackTitleLanguage = 'uilang',
): Promise<ResolvedPlaybackMetadata> {
  const { videoId, url, uiLang, domTitle, domChannel } = snapshot;
  const thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  const channel = playbackChannel(snapshot);

  const fallback: ResolvedPlaybackMetadata = {
    kind: 'fallback',
    title: domTitle || 'YouTube',
    canonicalTitle: null,
    artists: domChannel || 'YouTube',
    artistCredits: [],
    channel,
    originUrl: null,
    thumbnailUrl,
    videoUrl: url,
  };

  try {
    const res = await fetch(`${apiBase}/public/videos/youtube/${videoId}?lang=${uiLang}`);
    if (!res.ok) return fallback;
    const body = (await res.json()) as VideoResponseBody;
    const recordings = body.data.recordings;
    if (recordings.length !== 1) return fallback;

    const recording = recordings[0];
    const allCredits = recording.isOrigin
      ? [...recording.artists, ...recording.work.creators]
      : [...recording.artists];
    const visible = dedupeByArtistPublicId(allCredits).filter((credit) => credit.isPublic);
    if (visible.length === 0) return fallback;

    const titleSource = recording.titles.length > 0
      ? recording.titles
      : recording.work.titles;
    const canonicalTitle = pickMainTitle(titleSource);
    const title = titleLanguage === 'main'
      ? canonicalTitle
      : formatWithOriginal(pickTitle(titleSource, uiLang), canonicalTitle);
    const artists = titleLanguage === 'main'
      ? visible.map((credit) => credit.originalName).join(', ')
      : visible.map((credit) => formatWithOriginal(credit.name, credit.originalName)).join(', ');
    const originUrl = recording.isOrigin
      ? null
      : await fetchOriginMainVideoUrl(apiBase, recording.work.publicId, uiLang);

    return {
      kind: 'db',
      title: title || domTitle || 'YouTube',
      canonicalTitle: canonicalTitle || null,
      artists,
      artistCredits: visible.map((credit) => ({
        publicId: credit.artistPublicId,
        name: credit.name,
        originalName: credit.originalName,
        role: credit.role,
      })),
      channel,
      originUrl,
      thumbnailUrl,
      videoUrl: url,
    };
  } catch {
    return fallback;
  }
}

function playbackChannel(snapshot: PlaybackMetadataInput): ResolvedPlaybackChannel {
  const externalId = snapshot.channelId ?? null;
  return {
    externalId,
    name: snapshot.domChannel || 'YouTube',
    url: snapshot.channelUrl ?? (externalId
      ? `https://www.youtube.com/channel/${encodeURIComponent(externalId)}`
      : null),
  };
}

async function fetchOriginMainVideoUrl(
  apiBase: string,
  workPublicId: string,
  lang: string,
): Promise<string | null> {
  try {
    const res = await fetch(
      `${apiBase}/public/works/${workPublicId}/recordings?isOrigin=true&limit=1&lang=${lang}`,
    );
    if (!res.ok) return null;
    const body = (await res.json()) as RecordingListBody;
    const items = body.data;
    if (items.length === 0 || !items[0].mainVideo) return null;
    const { platform, externalId } = items[0].mainVideo;
    if (platform !== 'youtube') return null;
    return `https://www.youtube.com/watch?v=${externalId}`;
  } catch {
    return null;
  }
}

function dedupeByArtistPublicId(credits: ApiArtist[]): ApiArtist[] {
  const byId = new Map<string, ApiArtist>();
  const order: string[] = [];
  for (const credit of credits) {
    const existing = byId.get(credit.artistPublicId);
    if (!existing) {
      byId.set(credit.artistPublicId, { ...credit });
      order.push(credit.artistPublicId);
    } else {
      existing.isPublic = existing.isPublic || credit.isPublic;
    }
  }
  return order.map((id) => byId.get(id)!);
}
