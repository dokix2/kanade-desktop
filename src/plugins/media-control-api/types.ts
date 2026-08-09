export type ObservedPlaybackState = Readonly<{
  videoId: string;
  url: string;
  title: string;
  artist: string;
  channelId: string | null;
  channelUrl: string | null;
  uiLang: string;
  playing: boolean;
  paused: boolean;
  ended: boolean;
  positionSeconds: number;
  durationSeconds: number | null;
  isLive: boolean;
  loopEnabled: boolean;
  canPrevious: boolean;
  canNext: boolean;
  observedAt: number;
}>;

export type RendererMediaCommand =
  | Readonly<{ command: 'toggle-playback' }>
  | Readonly<{ command: 'previous' }>
  | Readonly<{ command: 'next' }>
  | Readonly<{ command: 'seek-relative'; offsetSeconds: number }>
  | Readonly<{ command: 'set-loop'; enabled: boolean }>;

export type RendererMediaCommandEnvelope = Readonly<{
  commandId: string;
  command: RendererMediaCommand;
}>;

export type RendererMediaCommandResult = Readonly<{
  commandId: string;
  ok: boolean;
  error?: string;
}>;
