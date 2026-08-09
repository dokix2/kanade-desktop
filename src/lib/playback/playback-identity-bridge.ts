export const PLAYBACK_IDENTITY_CHANGED_EVENT = 'kanade-playback-identity-changed';

const ATTR_VIDEO_ID = 'data-kanade-playback-video-id';
const ATTR_TITLE = 'data-kanade-playback-title';
const ATTR_AUTHOR = 'data-kanade-playback-author';

export type BridgedPlaybackIdentity = Readonly<{
  videoId: string | null;
  title: string | null;
  author: string | null;
}>;

export function readBridgedPlaybackIdentity(
  doc: Pick<Document, 'documentElement'> = document,
): BridgedPlaybackIdentity {
  const root = doc.documentElement;
  return {
    videoId: normalizedAttribute(root?.getAttribute(ATTR_VIDEO_ID)),
    title: normalizedAttribute(root?.getAttribute(ATTR_TITLE)),
    author: normalizedAttribute(root?.getAttribute(ATTR_AUTHOR)),
  };
}

/**
 * Runs in YouTube's main JS world. Context isolation intentionally hides
 * YouTube's player expando methods from preload, so this copies only the
 * current public identity into DOM attributes shared by both worlds.
 */
export function installPlaybackIdentityBridgeInWorld(
  target: Record<string, unknown>,
  doc: Document,
  MutationObserverType: typeof MutationObserver,
  scheduleMicrotask: (callback: () => void) => void,
): () => void {
  const key = '__kanadePlaybackIdentityBridge';
  const eventName = 'kanade-playback-identity-changed';
  const attributes = {
    videoId: 'data-kanade-playback-video-id',
    title: 'data-kanade-playback-title',
    author: 'data-kanade-playback-author',
  };
  const previous = target[key] as { dispose?: () => void } | undefined;
  previous?.dispose?.();

  let currentVideo: HTMLVideoElement | null = null;
  let removeVideoListeners = (): void => undefined;
  let mutationObserver: MutationObserver | undefined;
  let queued = false;

  const setAttribute = (name: string, value: unknown): boolean => {
    const root = doc.documentElement;
    if (!root) return false;
    const next = typeof value === 'string' && value.trim() ? value.trim() : null;
    if (next === null) {
      if (!root.hasAttribute(name)) return false;
      root.removeAttribute(name);
      return true;
    }
    if (root.getAttribute(name) === next) return false;
    root.setAttribute(name, next);
    return true;
  };

  const publish = (): void => {
    const player = doc.getElementById('movie_player') as (HTMLElement & {
      getVideoData?: () => { video_id?: string; title?: string; author?: string } | null;
    }) | null;
    let data: { video_id?: string; title?: string; author?: string } | null = null;
    try {
      data = player?.getVideoData?.() ?? null;
    } catch {
      data = null;
    }
    const hasConnectedVideo = currentVideo?.isConnected === true;
    // YouTube briefly returns null while moving or reloading the same player.
    // Keep the last good identity until either valid data arrives or the video
    // is actually gone; otherwise every presentation transition clears media.
    if (!data?.video_id && hasConnectedVideo) return;
    const changed = [
      setAttribute(attributes.videoId, data?.video_id),
      setAttribute(attributes.title, data?.title),
      setAttribute(attributes.author, data?.author),
    ].some(Boolean);
    if (changed) {
      const EventType = doc.defaultView?.Event;
      if (EventType) doc.dispatchEvent(new EventType(eventName));
    }
  };

  const bind = (): void => {
    queued = false;
    const next = doc.querySelector<HTMLVideoElement>(
      '#movie_player video.html5-main-video, ytd-miniplayer video.html5-main-video, video.html5-main-video',
    );
    if (next !== currentVideo) {
      removeVideoListeners();
      currentVideo = next;
      if (next) {
        const events = ['loadstart', 'loadedmetadata', 'loadeddata', 'playing', 'durationchange'] as const;
        for (const event of events) next.addEventListener(event, publish);
        removeVideoListeners = () => {
          for (const event of events) next.removeEventListener(event, publish);
        };
      } else {
        removeVideoListeners = (): void => undefined;
      }
    }
    publish();
  };

  const queue = (): void => {
    if (queued) return;
    queued = true;
    scheduleMicrotask(bind);
  };
  const handleMutations: MutationCallback = (records): void => {
    for (const record of records) {
      for (const node of [...record.addedNodes, ...record.removedNodes]) {
        if (node.nodeType !== 1) continue;
        const element = node as Element;
        if (
          element.matches('video, #movie_player, ytd-miniplayer')
          || element.querySelector('video, #movie_player, ytd-miniplayer')
        ) {
          queue();
          return;
        }
      }
    }
  };
  const navigationEvents = ['yt-navigate-finish', 'yt-page-data-updated'] as const;
  for (const event of navigationEvents) doc.addEventListener(event, queue);
  doc.defaultView?.addEventListener('load', queue);
  const root = doc.documentElement;
  if (root) {
    mutationObserver = new MutationObserverType(handleMutations);
    mutationObserver.observe(root, { childList: true, subtree: true });
  }
  bind();

  const bridge = {
    dispose: (): void => {
      mutationObserver?.disconnect();
      for (const event of navigationEvents) doc.removeEventListener(event, queue);
      doc.defaultView?.removeEventListener('load', queue);
      removeVideoListeners();
      if (target[key] === bridge) delete target[key];
    },
  };
  target[key] = bridge;
  return bridge.dispose;
}

export const MAIN_WORLD_PLAYBACK_IDENTITY_BRIDGE_SOURCE = `(${installPlaybackIdentityBridgeInWorld.toString()})(globalThis, document, MutationObserver, queueMicrotask)`;

function normalizedAttribute(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}
