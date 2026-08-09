import type { NativePictureInPictureState } from '../../lib/playback/native-picture-in-picture.js';

const BUTTON_CLASS = 'kanade-native-pip-button';
const OVERLAY_CLASS = 'kanade-native-pip-overlay';
const STYLE_ID = 'kanade-native-pip-style';

export type NativePictureInPictureStrings = Readonly<{
  enter: string;
  exit: string;
  activeOverlay: string;
  shortcut: string;
}>;

export class NativePictureInPictureView {
  private observer: MutationObserver | undefined;
  private button: HTMLButtonElement | null = null;
  private overlay: HTMLElement | null = null;
  private state: NativePictureInPictureState = {
    active: false,
    available: false,
    youtubeMiniplayer: false,
    reason: 'no-active-video',
  };

  constructor(
    private readonly doc: Document,
    private readonly setEnabled: (enabled: boolean) => Promise<unknown>,
    private strings: NativePictureInPictureStrings,
  ) {}

  start(): void {
    if (this.observer) return;
    this.installStyles();
    this.ensureMounted();
    this.observer = new MutationObserver(() => this.ensureMounted());
    const root = this.doc.documentElement ?? this.doc.body;
    if (root) this.observer.observe(root, { childList: true, subtree: true });
  }

  render(state: NativePictureInPictureState): void {
    this.state = state;
    this.ensureMounted();
    const button = this.button;
    if (button) {
      const label = state.active ? this.strings.exit : this.strings.enter;
      button.disabled = !state.active && !state.available;
      button.title = `${label} (${this.strings.shortcut})`;
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', String(state.active));
    }
    if (this.overlay) {
      this.overlay.hidden = !state.active;
      this.overlay.querySelector('[data-native-pip-label]')!.textContent = this.strings.activeOverlay;
    }
  }

  setStrings(strings: NativePictureInPictureStrings): void {
    this.strings = strings;
    this.render(this.state);
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.button?.remove();
    this.overlay?.remove();
    this.doc.getElementById(STYLE_ID)?.remove();
    this.button = null;
    this.overlay = null;
  }

  private ensureMounted(): void {
    const controls = this.doc.querySelector<HTMLElement>('.ytp-right-controls');
    if (controls && (!this.button || !this.button.isConnected)) {
      this.button = this.createButton();
      const fullscreen = controls.querySelector('.ytp-fullscreen-button');
      controls.insertBefore(this.button, directChildContaining(controls, fullscreen));
    }
    const player = this.doc.querySelector<HTMLElement>('#movie_player');
    if (player && (!this.overlay || !this.overlay.isConnected)) {
      this.overlay = this.createOverlay();
      player.append(this.overlay);
    }
    if (this.button) {
      const label = this.state.active ? this.strings.exit : this.strings.enter;
      this.button.disabled = !this.state.active && !this.state.available;
      this.button.title = `${label} (${this.strings.shortcut})`;
      this.button.setAttribute('aria-label', label);
      this.button.setAttribute('aria-pressed', String(this.state.active));
    }
    if (this.overlay) this.overlay.hidden = !this.state.active;
  }

  private createButton(): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = `ytp-button ${BUTTON_CLASS}`;
    button.innerHTML = `
      <svg viewBox="0 0 36 36" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M7 8h22a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V11a3 3 0 0 1 3-3Zm0 3v14h22V11H7Z"/>
        <rect x="17" y="16" width="11" height="7" rx="1.4" fill="currentColor"/>
      </svg>`;
    button.addEventListener('click', () => {
      void this.setEnabled(!this.state.active).catch((error) => {
        console.warn('[native-picture-in-picture] command failed', error);
      });
    });
    return button;
  }

  private createOverlay(): HTMLElement {
    const overlay = this.doc.createElement('div');
    overlay.className = OVERLAY_CLASS;
    overlay.hidden = true;
    const icon = this.doc.createElement('span');
    icon.className = 'kanade-native-pip-overlay-icon';
    icon.setAttribute('aria-hidden', 'true');
    const label = this.doc.createElement('span');
    label.dataset.nativePipLabel = '';
    label.textContent = this.strings.activeOverlay;
    overlay.append(icon, label);
    return overlay;
  }

  private installStyles(): void {
    if (this.doc.getElementById(STYLE_ID)) return;
    const style = this.doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .${BUTTON_CLASS} { color: #fff; }
      .${BUTTON_CLASS}:disabled { opacity: .35; cursor: default; }
      .${BUTTON_CLASS} svg { width: 100%; height: 100%; padding: 8px; box-sizing: border-box; }
      .${OVERLAY_CLASS} {
        position: absolute; inset: 0; z-index: 4; pointer-events: none;
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 14px; color: #fff; background: #000;
        font: 500 16px/1.4 -apple-system, BlinkMacSystemFont, sans-serif;
      }
      .${OVERLAY_CLASS}[hidden] { display: none !important; }
      .kanade-native-pip-overlay-icon {
        width: 54px; height: 34px; border: 3px solid currentColor; border-radius: 5px;
        position: relative; opacity: .9;
      }
      .kanade-native-pip-overlay-icon::after {
        content: ''; position: absolute; width: 24px; height: 15px; right: 4px; bottom: 4px;
        border-radius: 2px; background: currentColor;
      }
    `;
    (this.doc.head ?? this.doc.documentElement).append(style);
  }
}

function directChildContaining(parent: Element, descendant: Element | null): Element | null {
  let candidate = descendant;
  while (candidate?.parentElement && candidate.parentElement !== parent) {
    candidate = candidate.parentElement;
  }
  return candidate?.parentElement === parent ? candidate : null;
}
