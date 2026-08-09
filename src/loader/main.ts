import type { BrowserWindow, IpcMain } from 'electron';
import type { BackendContext, PluginCleanup, PluginDef } from '../types/plugins.js';

type LoadedPlugin = Readonly<{
  def: PluginDef;
  disposeContext: () => void;
  cleanup?: PluginCleanup;
}>;

const loadedPlugins = new Map<string, LoadedPlugin>();

function createBackendContext(
  id: string,
  win: BrowserWindow,
  ipcMain: IpcMain,
): { context: BackendContext; dispose: () => void } {
  const disposers: Array<() => void> = [];
  const context: BackendContext = {
    ipc: {
      send: (event, ...args) => win.webContents.send(`plugin:${id}:${event}`, ...args),
      handle: (event, listener) => {
        const channel = `plugin:${id}:${event}`;
        ipcMain.handle(channel, (_e, ...args) => listener(...args));
        const dispose = () => ipcMain.removeHandler(channel);
        disposers.push(dispose);
        return dispose;
      },
      on: (event, listener) => {
        const channel = `plugin:${id}:${event}`;
        const wrapped = (_event: Electron.IpcMainEvent, ...args: unknown[]) => listener(...args);
        ipcMain.on(channel, wrapped);
        const dispose = () => ipcMain.removeListener(channel, wrapped);
        disposers.push(dispose);
        return dispose;
      },
      onFromRenderer: (event, listener) => {
        const channel = `plugin:${id}:${event}`;
        const wrapped = (ipcEvent: Electron.IpcMainEvent, ...args: unknown[]) => listener({
          id: ipcEvent.sender.id,
          send: (replyEvent, ...replyArgs) => {
            ipcEvent.sender.send(`plugin:${id}:${replyEvent}`, ...replyArgs);
          },
        }, ...args);
        ipcMain.on(channel, wrapped);
        const dispose = () => ipcMain.removeListener(channel, wrapped);
        disposers.push(dispose);
        return dispose;
      },
    },
    window: win,
  };
  return {
    context,
    dispose: () => {
      for (const dispose of disposers.splice(0).reverse()) dispose();
    },
  };
}

export async function loadAllMainPlugins(
  plugins: Record<string, PluginDef>,
  win: BrowserWindow,
  ipcMain: IpcMain,
): Promise<void> {
  if (loadedPlugins.size > 0) await unloadAllMainPlugins();

  for (const [id, def] of Object.entries(plugins)) {
    if (def.config?.enabled === false) continue;

    const { context, dispose } = createBackendContext(id, win, ipcMain);
    try {
      let cleanup: void | PluginCleanup = undefined;
      if (typeof def.backend === 'function') {
        cleanup = await def.backend(context);
      } else if (def.backend?.start) {
        cleanup = await def.backend.start(context);
      }
      loadedPlugins.set(id, {
        def,
        disposeContext: dispose,
        ...(typeof cleanup === 'function' ? { cleanup } : {}),
      });
    } catch (error) {
      dispose();
      console.error(`[kanade-loader] FAILED main plugin: ${id}`, error);
    }
  }
}

export async function unloadAllMainPlugins(): Promise<void> {
  const entries = [...loadedPlugins.entries()].reverse();
  loadedPlugins.clear();
  for (const [id, { def, disposeContext, cleanup }] of entries) {
    try {
      try {
        if (typeof def.backend !== 'function' && def.backend?.stop) {
          await def.backend.stop();
        }
      } finally {
        await cleanup?.();
      }
    } catch (error) {
      console.error(`[kanade-loader] FAILED stopping main plugin: ${id}`, error);
    } finally {
      disposeContext();
    }
  }
}
