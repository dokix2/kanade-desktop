export const MEDIA_CONTROL_PROTOCOL_VERSION = 1 as const;

export type PlaybackStatus = 'unavailable' | 'playing' | 'paused' | 'ended';

export type MediaPlaybackMetadata = Readonly<{
  source: 'server' | 'youtube';
  canonicalTitle: string | null;
  artistCredits: readonly Readonly<{
    publicId: string;
    name: string;
    originalName: string;
    role: string | null;
  }>[];
  channel: Readonly<{
    externalId: string | null;
    name: string;
    url: string | null;
  }>;
  videoUrl: string;
  originUrl: string | null;
}>;

export type PlaybackState = Readonly<{
  available: boolean;
  status: PlaybackStatus;
  videoId: string | null;
  title: string;
  artist: string;
  artworkUrl: string | null;
  playing: boolean;
  positionSeconds: number;
  durationSeconds: number | null;
  isLive: boolean;
  loopEnabled: boolean;
  canPrevious: boolean;
  canNext: boolean;
  metadata: MediaPlaybackMetadata | null;
}>;

export type MediaPresentationState = Readonly<{
  nativePictureInPicture: Readonly<{
    active: boolean;
    available: boolean;
    reason: 'unsupported' | 'no-active-video' | 'video-not-ready' | 'disabled-by-video' | 'request-failed' | null;
  }>;
  youtubeMiniplayer: boolean;
}>;

export type MediaControlState = Readonly<{
  protocolVersion: typeof MEDIA_CONTROL_PROTOCOL_VERSION;
  type: 'state';
  revision: number;
  observedAt: number;
  playback: PlaybackState;
  presentation: MediaPresentationState;
  integrations: Readonly<{
    discordEnabled: boolean;
  }>;
}>;

export type MediaControlCommand =
  | command<'get-state'>
  | command<'toggle-playback'>
  | command<'previous'>
  | command<'next'>
  | command<'seek-relative', { offsetSeconds: number }>
  | command<'set-loop', { enabled: boolean }>
  | command<'set-native-picture-in-picture', { enabled: boolean }>
  | command<'set-discord-enabled', { enabled: boolean }>;

type command<Name extends string, Fields extends object = object> = Readonly<{
  protocolVersion: typeof MEDIA_CONTROL_PROTOCOL_VERSION;
  type: 'command';
  requestId: string;
  command: Name;
}> & Readonly<Fields>;

export type MediaControlReply =
  | Readonly<{
      protocolVersion: typeof MEDIA_CONTROL_PROTOCOL_VERSION;
      type: 'ack';
      requestId: string;
    }>
  | Readonly<{
      protocolVersion: typeof MEDIA_CONTROL_PROTOCOL_VERSION;
      type: 'error';
      requestId?: string;
      code: 'invalid-message' | 'command-failed';
      message: string;
    }>;

export function decodeMediaControlCommand(input: string): MediaControlCommand {
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch {
    throw new Error('Message must be valid JSON.');
  }
  if (!isObject(value)) throw new Error('Message must be an object.');
  if (value.protocolVersion !== MEDIA_CONTROL_PROTOCOL_VERSION) {
    throw new Error(`Unsupported protocolVersion "${String(value.protocolVersion)}".`);
  }
  if (value.type !== 'command') throw new Error('Message type must be "command".');
  const requestId = nonEmptyString(value.requestId, 'requestId', 128);
  const base = {
    protocolVersion: MEDIA_CONTROL_PROTOCOL_VERSION,
    type: 'command' as const,
    requestId,
  };
  switch (value.command) {
    case 'get-state':
    case 'toggle-playback':
    case 'previous':
    case 'next':
      return { ...base, command: value.command };
    case 'seek-relative': {
      const offsetSeconds = finiteNumber(value.offsetSeconds, 'offsetSeconds');
      if (offsetSeconds === 0 || Math.abs(offsetSeconds) > 3_600) {
        throw new Error('offsetSeconds must be between -3600 and 3600, excluding 0.');
      }
      return { ...base, command: value.command, offsetSeconds };
    }
    case 'set-loop':
    case 'set-native-picture-in-picture':
    case 'set-discord-enabled':
      if (typeof value.enabled !== 'boolean') throw new Error('enabled must be boolean.');
      return { ...base, command: value.command, enabled: value.enabled };
    default:
      throw new Error(`Unsupported command "${String(value.command)}".`);
  }
}

export function encodeMediaControlMessage(
  message: MediaControlState | MediaControlReply,
): string {
  return `${JSON.stringify(message)}\n`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown, name: string, maxLength: number): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) {
    throw new Error(`${name} must be a non-empty string up to ${maxLength} characters.`);
  }
  return value;
}

function finiteNumber(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${name} must be a finite number.`);
  }
  return value;
}
