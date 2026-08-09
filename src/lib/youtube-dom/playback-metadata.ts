import { extractOwnerLabel } from './owner-channels.js';
import { readBridgedPlaybackIdentity } from '../playback/playback-identity-bridge.js';

/** Reads the title owned by the actual YouTube player before falling back to document.title. */
export function extractPlaybackTitle(): string {
  const data = getMoviePlayer()?.getVideoData?.();
  if (data?.title) return data.title.trim();
  const bridged = readBridgedPlaybackIdentity();
  if (bridged.title) return bridged.title;
  return document.title
    .replace(/^\(\d+\)\s*/, '')
    .replace(/\s*-\s*YouTube\s*$/i, '')
    .trim();
}

/** Reads the owner label for watch pages and the visible handle for Shorts. */
export function extractPlaybackArtist(): string | null {
  if (typeof window !== 'undefined' && window.location?.pathname?.startsWith('/shorts/')) {
    return extractShortsChannelHandle();
  }
  return readBridgedPlaybackIdentity().author ?? extractOwnerLabel();
}

/** Reads the video id currently loaded in YouTube's player. */
export function getPlaybackVideoId(): string | null {
  const data = getMoviePlayer()?.getVideoData?.();
  return data?.video_id || readBridgedPlaybackIdentity().videoId;
}

function extractShortsChannelHandle(): string | null {
  const viewportHeight = window.innerHeight;
  const links = document.querySelectorAll<HTMLAnchorElement>(
    'a[href^="/@"][href$="/shorts"], a[href*="/channel/"][href$="/shorts"]',
  );
  for (const link of links) {
    const rect = link.getBoundingClientRect();
    const visible = rect.width > 0
      && rect.height > 0
      && rect.top < viewportHeight
      && rect.bottom > 0;
    if (!visible) continue;
    const text = link.textContent?.trim();
    if (text) return text;
  }
  return null;
}

interface YouTubeMoviePlayer {
  getVideoData?: () => { video_id?: string; title?: string; author?: string };
}

function getMoviePlayer(): YouTubeMoviePlayer | null {
  return document.getElementById('movie_player') as YouTubeMoviePlayer | null;
}
