/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NativePictureInPictureView } from './view.js';

describe('NativePictureInPictureView', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="movie_player">
        <div class="ytp-right-controls">
          <div class="ytp-fullscreen-container">
            <button class="ytp-fullscreen-button"></button>
          </div>
        </div>
      </div>
    `;
  });

  it('injects a distinct player button before fullscreen and requests an idempotent state', () => {
    const setEnabled = vi.fn(async () => undefined);
    const view = new NativePictureInPictureView(document, setEnabled, strings());
    view.start();
    view.render(state({ available: true, reason: null }));

    const controls = document.querySelector('.ytp-right-controls')!;
    const button = document.querySelector<HTMLButtonElement>('.kanade-native-pip-button')!;
    expect(button.nextElementSibling).toBe(controls.querySelector('.ytp-fullscreen-container'));
    expect(button.nextElementSibling?.querySelector('.ytp-fullscreen-button')).not.toBeNull();
    expect(button.title).toBe('Enter macOS Picture in Picture (⌥⌘P)');
    expect(button.getAttribute('aria-pressed')).toBe('false');

    button.click();
    expect(setEnabled).toHaveBeenCalledWith(true);
    view.stop();
  });

  it('shows a non-interactive source overlay and exit state only while native PiP is active', () => {
    const setEnabled = vi.fn(async () => undefined);
    const view = new NativePictureInPictureView(document, setEnabled, strings());
    view.start();
    view.render(state({ active: true, available: true, reason: null }));

    const button = document.querySelector<HTMLButtonElement>('.kanade-native-pip-button')!;
    const overlay = document.querySelector<HTMLElement>('.kanade-native-pip-overlay')!;
    expect(button.title).toBe('Exit macOS Picture in Picture (⌥⌘P)');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(overlay.hidden).toBe(false);
    expect(overlay.textContent).toContain('Playing in macOS Picture in Picture');

    button.click();
    expect(setEnabled).toHaveBeenCalledWith(false);
    view.render(state({ available: true, reason: null }));
    expect(overlay.hidden).toBe(true);
    view.stop();
  });

  it('disables entry without an eligible video and removes injected UI on cleanup', () => {
    const view = new NativePictureInPictureView(document, vi.fn(async () => undefined), strings());
    view.start();
    view.render(state());

    expect(document.querySelector<HTMLButtonElement>('.kanade-native-pip-button')?.disabled).toBe(true);
    view.stop();
    expect(document.querySelector('.kanade-native-pip-button')).toBeNull();
    expect(document.querySelector('.kanade-native-pip-overlay')).toBeNull();
  });
});

function state(overrides: Record<string, unknown> = {}) {
  return {
    active: false,
    available: false,
    youtubeMiniplayer: false,
    reason: 'no-active-video' as const,
    ...overrides,
  };
}

function strings() {
  return {
    enter: 'Enter macOS Picture in Picture',
    exit: 'Exit macOS Picture in Picture',
    activeOverlay: 'Playing in macOS Picture in Picture',
    shortcut: '⌥⌘P',
  };
}
