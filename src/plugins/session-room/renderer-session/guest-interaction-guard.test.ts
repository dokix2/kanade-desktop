// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { setupGuestInteractionGuard } from './guest-interaction-guard.js';

afterEach(() => document.body.replaceChildren());

describe('setupGuestInteractionGuard', () => {
  it('blocks shared playback controls for a playlist guest while leaving volume local', () => {
    document.body.innerHTML = `
      <button class="ytp-play-button"></button>
      <button class="ytp-mute-button"></button>
    `;
    const execute = vi.fn();
    const rejected = vi.fn();
    const dispose = setupGuestInteractionGuard({
      document,
      isGuest: () => true,
      permission: () => 'playlist',
      execute,
      onRejected: rejected,
      getDuration: () => 100,
    });

    const play = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('.ytp-play-button')!.dispatchEvent(play);
    const mute = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('.ytp-mute-button')!.dispatchEvent(mute);

    expect(play.defaultPrevented).toBe(true);
    expect(mute.defaultPrevented).toBe(false);
    expect(execute).not.toHaveBeenCalled();
    expect(rejected).toHaveBeenCalledOnce();
    dispose();
  });

  it('turns all-permission guest buttons and keyboard shortcuts into host requests', () => {
    document.body.innerHTML = `
      <button class="ytp-play-button"></button>
      <button class="ytp-next-button"></button>
    `;
    const execute = vi.fn(async () => true);
    const dispose = setupGuestInteractionGuard({
      document,
      isGuest: () => true,
      permission: () => 'all',
      execute,
      getDuration: () => 100,
    });

    document.querySelector('.ytp-play-button')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true }),
    );
    document.querySelector('.ytp-next-button')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true }),
    );
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'l',
      bubbles: true,
      cancelable: true,
    }));

    expect(execute).toHaveBeenNthCalledWith(1, { command: 'toggle-playback' });
    expect(execute).toHaveBeenNthCalledWith(2, { command: 'next' });
    expect(execute).toHaveBeenNthCalledWith(3, { command: 'seek-relative', offsetSeconds: 10 });
    dispose();
  });

  it('converts a progress-bar pointer position into an authoritative seek request', () => {
    document.body.innerHTML = '<div class="ytp-progress-bar"></div>';
    const progress = document.querySelector('.ytp-progress-bar') as HTMLElement;
    progress.getBoundingClientRect = () => ({ left: 10, width: 200 } as DOMRect);
    const execute = vi.fn(async () => true);
    const dispose = setupGuestInteractionGuard({
      document,
      isGuest: () => true,
      permission: () => 'all',
      execute,
      getDuration: () => 120,
    });

    progress.dispatchEvent(new PointerEvent('pointerdown', {
      clientX: 110,
      bubbles: true,
      cancelable: true,
    }));

    expect(execute).toHaveBeenCalledWith({ command: 'seek-to', positionSeconds: 60 });
    dispose();
  });

  it('routes host previous and next buttons through the session navigator', () => {
    document.body.innerHTML = `
      <button class="ytp-prev-button"></button>
      <button class="ytp-next-button"></button>
    `;
    const execute = vi.fn(async () => true);
    const dispose = setupGuestInteractionGuard({
      document,
      isGuest: () => false,
      isSession: () => true,
      permission: () => 'host-only',
      execute,
      getDuration: () => 100,
    });

    const previous = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('.ytp-prev-button')!.dispatchEvent(previous);
    const next = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('.ytp-next-button')!.dispatchEvent(next);

    expect(previous.defaultPrevented).toBe(true);
    expect(next.defaultPrevented).toBe(true);
    expect(execute).toHaveBeenNthCalledWith(1, { command: 'previous' });
    expect(execute).toHaveBeenNthCalledWith(2, { command: 'next' });
    dispose();
  });
});
