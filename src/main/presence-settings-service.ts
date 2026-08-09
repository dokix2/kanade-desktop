import type { KanadeConfig, PresenceConfig } from '../config/store.js';

export interface PresenceSettingsService {
  getEnabled(): boolean;
  setEnabled(enabled: boolean): void;
  applyConfig(config: PresenceConfig): void;
}

export interface PresenceSettingsServiceDependencies {
  readSettings(): KanadeConfig;
  readPresence(): PresenceConfig;
  writeSettings(settings: KanadeConfig): void;
  applyRuntime(config: PresenceConfig): void;
  broadcast(settings: KanadeConfig): void;
}

/**
 * Owns Discord-presence setting changes without depending on either Electron
 * or the Discord plugin. Adapters provide persistence, broadcasts, and the
 * active runtime integration at the application composition boundary.
 */
export function createPresenceSettingsService(
  dependencies: PresenceSettingsServiceDependencies,
): PresenceSettingsService {
  return {
    getEnabled: () => dependencies.readPresence().enabled,
    setEnabled: (enabled) => {
      const presence = { ...dependencies.readPresence(), enabled };
      const settings = { ...dependencies.readSettings(), presence };
      dependencies.writeSettings(settings);
      dependencies.applyRuntime(presence);
      dependencies.broadcast(settings);
    },
    applyConfig: (config) => dependencies.applyRuntime(config),
  };
}
