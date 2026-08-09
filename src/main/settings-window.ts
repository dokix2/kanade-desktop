import { BrowserWindow } from 'electron';

export class SettingsWindowController {
  private window: BrowserWindow | null = null;

  constructor(
    private readonly preloadPath: string,
    private readonly rendererUrl: string | undefined,
    private readonly rendererFile: string,
  ) {}

  get current(): BrowserWindow | null {
    return this.window && !this.window.isDestroyed() ? this.window : null;
  }

  open(parent: BrowserWindow): BrowserWindow {
    const current = this.current;
    if (current) {
      current.focus();
      return current;
    }
    const win = new BrowserWindow({
      width: 480,
      height: 460,
      parent,
      modal: false,
      title: 'YouTube Settings',
      backgroundColor: '#0f0f0f',
      webPreferences: {
        contextIsolation: true,
        preload: this.preloadPath,
        sandbox: false,
      },
    });
    this.window = win;
    if (this.rendererUrl) {
      void win.loadURL(`${this.rendererUrl}/settings-window/index.html`);
    } else {
      void win.loadFile(this.rendererFile);
    }
    win.on('closed', () => {
      if (this.window === win) this.window = null;
    });
    return win;
  }
}
