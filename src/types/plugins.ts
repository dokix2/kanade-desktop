export interface PluginConfig {
  enabled: boolean;
  [key: string]: unknown;
}

export interface BackendContext {
  ipc: {
    send: (event: string, ...args: unknown[]) => void;
    handle: (event: string, listener: (...args: unknown[]) => unknown) => () => void;
    on: (event: string, listener: (...args: unknown[]) => void) => () => void;
    onFromRenderer?: (
      event: string,
      listener: (source: RendererIpcSource, ...args: unknown[]) => void,
    ) => () => void;
  };
  window: Electron.BrowserWindow;
}

export interface RendererIpcSource {
  readonly id: number;
  send(event: string, ...args: unknown[]): void;
}

export interface RendererContext {
  ipc: {
    send: (event: string, ...args: unknown[]) => void;
    invoke: (event: string, ...args: unknown[]) => Promise<unknown>;
    on: (event: string, listener: (...args: unknown[]) => void) => () => void;
  };
}

export type PluginCleanup = () => void | Promise<void>;
export type PluginStartResult = void | PluginCleanup;

export interface PluginDef<
  BackendProps = unknown,
  RendererProps = unknown,
  Config extends PluginConfig = PluginConfig,
> {
  name: () => string;
  description?: () => string;
  restartNeeded?: boolean;
  config?: Config;

  backend?:
    | ((ctx: BackendContext) => PluginStartResult | Promise<PluginStartResult>)
    | ({ start?: (ctx: BackendContext) => PluginStartResult | Promise<PluginStartResult>; stop?: PluginCleanup } & BackendProps);

  renderer?:
    | ((ctx: RendererContext) => PluginStartResult | Promise<PluginStartResult>)
    | ({ start?: (ctx: RendererContext) => PluginStartResult | Promise<PluginStartResult>; stop?: PluginCleanup } & RendererProps);
}
