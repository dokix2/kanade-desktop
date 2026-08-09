import type { PlaybackCommand } from '../../../lib/playback/player-control.js';
import type { PermissionMode } from '../shared/types.js';

export type GuestInteractionGuardOptions = Readonly<{
  document?: Document;
  isGuest: () => boolean;
  isSession?: () => boolean;
  permission: () => PermissionMode;
  execute: (command: PlaybackCommand) => Promise<boolean> | boolean;
  getDuration: () => number;
  onRejected?: () => void;
}>;

/** Captures only room-shared YouTube controls; local presentation controls remain untouched. */
export function setupGuestInteractionGuard(options: GuestInteractionGuardOptions): () => void {
  const doc = options.document ?? document;
  const isSession = options.isSession ?? options.isGuest;

  const dispatch = (event: Event, command: PlaybackCommand): void => {
    if (!options.isGuest()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (options.permission() !== 'all') {
      options.onRejected?.();
      return;
    }
    void options.execute(command);
  };

  const dispatchNavigation = (event: Event, command: PlaybackCommand): void => {
    if (!isSession()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (options.isGuest() && options.permission() !== 'all') {
      options.onRejected?.();
      return;
    }
    void options.execute(command);
  };

  const onClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('.ytp-play-button') || target.tagName === 'VIDEO') {
      if (options.isGuest()) dispatch(event, { command: 'toggle-playback' });
    } else if (target.closest('.ytp-prev-button')) {
      dispatchNavigation(event, { command: 'previous' });
    } else if (target.closest('.ytp-next-button')) {
      dispatchNavigation(event, { command: 'next' });
    }
  };

  const onPointerDown = (event: PointerEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    const progress = target?.closest('.ytp-progress-bar') as HTMLElement | null;
    if (!progress || !options.isGuest()) return;
    const duration = options.getDuration();
    if (!Number.isFinite(duration) || duration <= 0) {
      dispatch(event, { command: 'seek-to', positionSeconds: 0 });
      return;
    }
    const rect = progress.getBoundingClientRect();
    const ratio = rect.width > 0
      ? Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
      : 0;
    dispatch(event, { command: 'seek-to', positionSeconds: ratio * duration });
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.isContentEditable || target?.matches('input, textarea, select')) return;
    const command = keyboardCommand(event.key);
    if (!command) return;
    if (command.command === 'previous' || command.command === 'next') {
      dispatchNavigation(event, command);
    } else if (options.isGuest()) {
      dispatch(event, command);
    }
  };

  doc.addEventListener('click', onClick, true);
  doc.addEventListener('pointerdown', onPointerDown, true);
  doc.addEventListener('keydown', onKeyDown, true);
  return () => {
    doc.removeEventListener('click', onClick, true);
    doc.removeEventListener('pointerdown', onPointerDown, true);
    doc.removeEventListener('keydown', onKeyDown, true);
  };
}

function keyboardCommand(key: string): PlaybackCommand | null {
  switch (key) {
    case ' ':
    case 'k':
    case 'K':
    case 'MediaPlayPause':
      return { command: 'toggle-playback' };
    case 'j':
    case 'J':
      return { command: 'seek-relative', offsetSeconds: -10 };
    case 'l':
    case 'L':
      return { command: 'seek-relative', offsetSeconds: 10 };
    case 'ArrowLeft':
      return { command: 'seek-relative', offsetSeconds: -5 };
    case 'ArrowRight':
      return { command: 'seek-relative', offsetSeconds: 5 };
    case 'MediaTrackPrevious':
      return { command: 'previous' };
    case 'MediaTrackNext':
      return { command: 'next' };
    default:
      return null;
  }
}
