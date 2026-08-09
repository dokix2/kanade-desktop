import { describe, expect, it, vi } from 'vitest';
import type { KanadeConfig, PresenceConfig } from '../config/store.js';
import { createPresenceSettingsService } from './presence-settings-service.js';

const presence: PresenceConfig = {
  enabled: false,
  autoReconnect: true,
  activityTimeoutMinutes: 10,
  titleLanguage: 'uilang',
};

const settings: KanadeConfig = {
  adminApiKey: 'secret',
  apiBase: 'https://example.test/api',
  locale: 'ko',
  presence,
  session: { displayName: 'Dong' },
};

describe('presence settings service', () => {
  it('updates only Discord enabled state and notifies runtime and renderers', () => {
    let current = settings;
    const applyRuntime = vi.fn();
    const broadcast = vi.fn();
    const service = createPresenceSettingsService({
      readSettings: () => current,
      readPresence: () => current.presence,
      writeSettings: (next) => { current = next; },
      applyRuntime,
      broadcast,
    });

    service.setEnabled(true);

    expect(current).toEqual({
      ...settings,
      presence: { ...presence, enabled: true },
    });
    expect(applyRuntime).toHaveBeenCalledWith({ ...presence, enabled: true });
    expect(broadcast).toHaveBeenCalledWith(current);
    expect(service.getEnabled()).toBe(true);
  });

  it('applies a settings-window config without owning persistence', () => {
    const applyRuntime = vi.fn();
    const service = createPresenceSettingsService({
      readSettings: () => settings,
      readPresence: () => presence,
      writeSettings: vi.fn(),
      applyRuntime,
      broadcast: vi.fn(),
    });
    const next = { ...presence, activityTimeoutMinutes: 30 };

    service.applyConfig(next);

    expect(applyRuntime).toHaveBeenCalledWith(next);
  });
});
