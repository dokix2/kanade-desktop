import {
  isYouTubeMiniplayerPlayback,
  selectActivePlaybackVideo,
  type PlaybackDocument,
} from './active-video.js';

const HAVE_NOTHING = 0;

export type NativePictureInPictureReason =
  | 'unsupported'
  | 'no-active-video'
  | 'video-not-ready'
  | 'disabled-by-video'
  | 'request-failed';

export type NativePictureInPictureState = Readonly<{
  active: boolean;
  available: boolean;
  youtubeMiniplayer: boolean;
  reason: NativePictureInPictureReason | null;
}>;

export type NativePictureInPictureDocument = PlaybackDocument & Pick<
  Document,
  'pictureInPictureEnabled' | 'pictureInPictureElement' | 'exitPictureInPicture'
>;

export class NativePictureInPictureError extends Error {
  constructor(
    readonly code: NativePictureInPictureReason,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'NativePictureInPictureError';
  }
}

/** Serial, idempotent control of Chromium's native video PiP presentation. */
export class NativePictureInPictureController {
  private operationTail = Promise.resolve();

  constructor(private readonly doc: NativePictureInPictureDocument = document) {}

  get state(): NativePictureInPictureState {
    const video = selectActivePlaybackVideo(this.doc);
    const active = isVideo(this.doc.pictureInPictureElement);
    const reason = active ? null : unavailableReason(this.doc, video);
    return {
      active,
      available: active || reason === null,
      youtubeMiniplayer: video ? isYouTubeMiniplayerPlayback(video) : false,
      reason,
    };
  }

  setEnabled(enabled: boolean): Promise<NativePictureInPictureState> {
    const operation = this.operationTail.then(() => this.apply(enabled));
    this.operationTail = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private async apply(enabled: boolean): Promise<NativePictureInPictureState> {
    if (enabled) return this.enter();
    return this.exit();
  }

  private async enter(): Promise<NativePictureInPictureState> {
    if (this.state.active) return this.state;
    const video = selectActivePlaybackVideo(this.doc);
    const reason = unavailableReason(this.doc, video);
    if (reason || !video) throw capabilityError(reason ?? 'no-active-video');
    try {
      await video.requestPictureInPicture();
      return this.state;
    } catch (error) {
      if (error instanceof NativePictureInPictureError) throw error;
      throw new NativePictureInPictureError(
        'request-failed',
        error instanceof Error ? error.message : 'Could not enter native Picture in Picture.',
        { cause: error },
      );
    }
  }

  private async exit(): Promise<NativePictureInPictureState> {
    if (!this.state.active) return this.state;
    try {
      await this.doc.exitPictureInPicture();
      return this.state;
    } catch (error) {
      throw new NativePictureInPictureError(
        'request-failed',
        error instanceof Error ? error.message : 'Could not exit native Picture in Picture.',
        { cause: error },
      );
    }
  }
}

function unavailableReason(
  doc: NativePictureInPictureDocument,
  video: HTMLVideoElement | null,
): NativePictureInPictureReason | null {
  if (!doc.pictureInPictureEnabled) return 'unsupported';
  if (!video) return 'no-active-video';
  if (video.readyState === HAVE_NOTHING) return 'video-not-ready';
  if (video.disablePictureInPicture) return 'disabled-by-video';
  if (typeof video.requestPictureInPicture !== 'function') return 'unsupported';
  return null;
}

function capabilityError(reason: NativePictureInPictureReason): NativePictureInPictureError {
  const messages: Record<NativePictureInPictureReason, string> = {
    unsupported: 'Native Picture in Picture is unavailable.',
    'no-active-video': 'There is no active video.',
    'video-not-ready': 'The active video is not ready.',
    'disabled-by-video': 'Picture in Picture is disabled for this video.',
    'request-failed': 'Could not change native Picture in Picture state.',
  };
  return new NativePictureInPictureError(reason, messages[reason]);
}

function isVideo(value: Element | null): value is HTMLVideoElement {
  return value?.tagName === 'VIDEO';
}
