import { getCurrentVideoId } from '../../../lib/youtube-dom/video-id.js';
import { t } from '../../../i18n/index.js';
import type { RendererContext } from '../../../types/plugins.js';
import type { QueueItem } from '../shared/types.js';
import { showToast } from '../renderer-shared/toast.jsx';
import { fetchOembedMeta } from './youtube-meta.js';

type VideoMeta = { title: string; channelName: string; duration: number };
type OembedMeta = { title: string; channelName: string } | null;

export async function readWatchPagePlayerMeta(
  videoId: string,
  dependencies: {
    document?: Document;
    fetchMeta?: (videoId: string) => Promise<OembedMeta>;
  } = {},
): Promise<VideoMeta> {
  const doc = dependencies.document ?? document;
  const fetchMeta = dependencies.fetchMeta ?? fetchOembedMeta;
  const video = doc.querySelector('video') as HTMLVideoElement | null;
  const duration = video && Number.isFinite(video.duration) && video.duration > 0
    ? Math.floor(video.duration)
    : 0;
  const oembed = await fetchMeta(videoId);
  if (oembed) return { ...oembed, duration };
  return { title: videoId, channelName: '', duration };
}

export async function addCurrentVideoToQueue(ctx: RendererContext): Promise<void> {
  const videoId = getCurrentVideoId();
  if (!videoId) {
    showToast(t('session.toastVideoMetaNotFound'), 'warn');
    return;
  }
  const meta = await readWatchPagePlayerMeta(videoId);

  try {
    await ctx.ipc.invoke('queue.add', queuePayload(videoId, meta));
    showToast(t('session.toastAddSuccess'), 'info');
  } catch (error) {
    showQueueAddError(error);
  }
}

export async function promoteInitialVideo(
  ctx: RendererContext,
  videoId: string,
): Promise<void> {
  const meta = await readWatchPagePlayerMeta(videoId);
  try {
    const item = (await ctx.ipc.invoke('queue.add', queuePayload(videoId, meta))) as QueueItem;
    await ctx.ipc.invoke('queue.setCurrent', { itemId: item.id });
  } catch (error) {
    // Session creation already succeeded; the user can still add manually.
    console.warn('[session-room] initial video promote failed', error);
  }
}

function queuePayload(videoId: string, meta: VideoMeta) {
  return {
    videoId,
    videoTitle: meta.title,
    channelName: meta.channelName,
    videoDuration: meta.duration,
  };
}

function showQueueAddError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  const rateLimitMatch = message.match(/rate-limit:(\d+)/);
  if (rateLimitMatch) {
    const remainingMs = parseInt(rateLimitMatch[1], 10) || 0;
    showToast(
      t('session.toastAddCooldown', { sec: String(Math.ceil(remainingMs / 1000)) }),
      'warn',
    );
  } else if (message.includes('permission-denied:')) {
    showToast(t('session.toastAddPermissionDenied'), 'warn');
  } else {
    showToast(t('session.toastAddFailed'), 'error');
    console.warn('[session-room] queue.add (current) failed', error);
  }
}
