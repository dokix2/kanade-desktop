import { ipcRenderer } from 'electron';
import type { PluginCleanup, PluginDef, RendererContext } from '../types/plugins.js';

type LoadedPlugin = Readonly<{
  def: PluginDef;
  disposeContext: () => void;
  cleanup?: PluginCleanup;
}>;

const loadedPlugins = new Map<string, LoadedPlugin>();

function createRendererContext(id: string): {
  context: RendererContext;
  dispose: () => void;
} {
  const disposers: Array<() => void> = [];
  const context: RendererContext = {
    ipc: {
      send: (event, ...args) => ipcRenderer.send(`plugin:${id}:${event}`, ...args),
      invoke: (event, ...args) => ipcRenderer.invoke(`plugin:${id}:${event}`, ...args),
      on: (event, listener) => {
        const channel = `plugin:${id}:${event}`;
        const wrapped = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => listener(...args);
        ipcRenderer.on(channel, wrapped);
        const dispose = () => ipcRenderer.removeListener(channel, wrapped);
        disposers.push(dispose);
        return dispose;
      },
    },
  };
  return {
    context,
    dispose: () => {
      for (const dispose of disposers.splice(0).reverse()) dispose();
    },
  };
}

export async function loadAllRendererPlugins(
  plugins: Record<string, PluginDef>,
): Promise<void> {
  if (loadedPlugins.size > 0) await unloadAllRendererPlugins();

  for (const [id, def] of Object.entries(plugins)) {
    if (def.config?.enabled === false) continue;

    console.log('[kanade-loader] starting renderer plugin:', id);
    const { context, dispose } = createRendererContext(id);

    try {
      let cleanup: void | PluginCleanup = undefined;
      if (typeof def.renderer === 'function') {
        cleanup = await def.renderer(context);
      } else if (def.renderer?.start) {
        cleanup = await def.renderer.start(context);
      }
      console.log('[kanade-loader] loaded renderer plugin:', id);
      loadedPlugins.set(id, {
        def,
        disposeContext: dispose,
        ...(typeof cleanup === 'function' ? { cleanup } : {}),
      });
    } catch (err) {
      dispose();
      console.error('[kanade-loader] FAILED renderer plugin:', id, err);
    }
  }
}

export async function unloadAllRendererPlugins(): Promise<void> {
  const entries = [...loadedPlugins.entries()].reverse();
  loadedPlugins.clear();
  for (const [id, { def, disposeContext, cleanup }] of entries) {
    try {
      try {
        if (typeof def.renderer !== 'function' && def.renderer?.stop) {
          await def.renderer.stop();
        }
      } finally {
        await cleanup?.();
      }
    } catch (error) {
      console.error(`[kanade-loader] FAILED stopping renderer plugin: ${id}`, error);
    } finally {
      disposeContext();
    }
  }
}
