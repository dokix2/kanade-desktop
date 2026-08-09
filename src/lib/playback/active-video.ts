export type PlaybackDocument = Pick<Document, 'querySelector' | 'querySelectorAll'> &
  Partial<Pick<Document, 'pictureInPictureElement' | 'location'>>;

/**
 * Selects the video that owns audible playback.
 *
 * Native Picture-in-Picture wins even while the underlying YouTube page
 * navigates. Otherwise the canonical YouTube player wins over inline preview
 * videos. The final playing-video fallback supports non-standard player DOMs.
 */
export function selectActivePlaybackVideo(
  doc: PlaybackDocument = document,
): HTMLVideoElement | null {
  const pip = doc.pictureInPictureElement;
  if (isVideoElement(pip)) return pip;

  const mainCandidates = uniqueVideos([
    ...doc.querySelectorAll<HTMLVideoElement>('#movie_player video.html5-main-video'),
    ...doc.querySelectorAll<HTMLVideoElement>('ytd-miniplayer video.html5-main-video'),
    ...doc.querySelectorAll<HTMLVideoElement>('video.html5-main-video'),
    ...doc.querySelectorAll<HTMLVideoElement>('#movie_player video'),
  ]);
  const main = preferredVideo(mainCandidates);
  if (main) {
    if (
      !isYouTubeDocument(doc)
      || isActivelyPlaying(main)
      || isPictureInPicturePlayback(main, doc)
      || isYouTubePlaybackRoute(doc)
    ) return main;

    // YouTube commonly retains a loaded, paused <video> after leaving a watch
    // page. It is not an active player unless the site miniplayer/PiP owns it.
    return null;
  }

  // On YouTube, arbitrary <video> elements are normally muted hover previews.
  if (isYouTubeDocument(doc)) return null;
  return [...doc.querySelectorAll<HTMLVideoElement>('video')]
    .find(isActivelyPlaying) ?? null;
}

export function isPictureInPicturePlayback(
  video: HTMLVideoElement,
  doc: PlaybackDocument = document,
): boolean {
  return isNativePictureInPicturePlayback(video, doc)
    || isYouTubeMiniplayerPlayback(video);
}

export function isNativePictureInPicturePlayback(
  video: HTMLVideoElement,
  doc: PlaybackDocument = document,
): boolean {
  return doc.pictureInPictureElement === video;
}

export function isYouTubeMiniplayerPlayback(video: HTMLVideoElement): boolean {
  if (video.closest?.('ytd-miniplayer')) return true;
  return video.closest?.('#movie_player')?.classList.contains('ytp-player-minimized') === true;
}

function isActivelyPlaying(video: HTMLVideoElement): boolean {
  return !video.paused && !video.ended;
}

function isYouTubeDocument(doc: PlaybackDocument): boolean {
  const hostname = doc.location?.hostname.toLowerCase() ?? '';
  return hostname === 'youtube.com' || hostname.endsWith('.youtube.com');
}

function isYouTubePlaybackRoute(doc: PlaybackDocument): boolean {
  const pathname = doc.location?.pathname ?? '';
  return pathname === '/watch'
    || pathname.startsWith('/shorts/')
    || pathname.startsWith('/live/');
}

function preferredVideo(videos: readonly HTMLVideoElement[]): HTMLVideoElement | null {
  if (videos.length === 0) return null;
  return videos.find(isActivelyPlaying)
    ?? videos.find((video) => video.readyState > 0)
    ?? videos[0]
    ?? null;
}

function uniqueVideos(videos: readonly HTMLVideoElement[]): HTMLVideoElement[] {
  return [...new Set(videos)];
}

function isVideoElement(value: Element | null | undefined): value is HTMLVideoElement {
  return value?.tagName === 'VIDEO';
}
