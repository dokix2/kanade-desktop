import type { KanadeConfig, Locale, PresenceConfig, TitleLanguage } from './store.js';

const LOCALES = new Set<Locale>(['ko', 'en', 'ja']);
const TITLE_LANGUAGES = new Set<TitleLanguage>(['uilang', 'main']);

export function parseSettingsInput(input: unknown): KanadeConfig {
  const settings = object(input, 'settings');
  const presenceValue = object(settings.presence, 'settings.presence');
  const sessionValue = object(settings.session, 'settings.session');
  const activityTimeoutMinutes = finiteNumber(
    presenceValue.activityTimeoutMinutes,
    'settings.presence.activityTimeoutMinutes',
  );
  if (activityTimeoutMinutes < 0 || activityTimeoutMinutes > 240) {
    fail('settings.presence.activityTimeoutMinutes must be between 0 and 240');
  }

  const titleLanguage = string(presenceValue.titleLanguage, 'settings.presence.titleLanguage');
  if (!TITLE_LANGUAGES.has(titleLanguage as TitleLanguage)) {
    fail('settings.presence.titleLanguage is invalid');
  }

  const localeValue = settings.locale;
  if (localeValue !== null && (
    typeof localeValue !== 'string'
    || !LOCALES.has(localeValue as Locale)
  )) fail('settings.locale is invalid');

  const apiBase = boundedString(settings.apiBase, 'settings.apiBase', 2_048);
  let parsedBase: URL;
  try {
    parsedBase = new URL(apiBase);
  } catch {
    fail('settings.apiBase must be a valid URL');
  }
  if (parsedBase.protocol !== 'http:' && parsedBase.protocol !== 'https:') {
    fail('settings.apiBase must use http or https');
  }

  const presence: PresenceConfig = {
    enabled: boolean(presenceValue.enabled, 'settings.presence.enabled'),
    autoReconnect: boolean(
      presenceValue.autoReconnect,
      'settings.presence.autoReconnect',
    ),
    activityTimeoutMinutes,
    titleLanguage: titleLanguage as TitleLanguage,
  };

  return {
    adminApiKey: boundedString(settings.adminApiKey, 'settings.adminApiKey', 4_096),
    apiBase,
    presence,
    locale: localeValue as Locale | null,
    session: {
      displayName: boundedString(sessionValue.displayName, 'settings.session.displayName', 80),
    },
  };
}

function object(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${name} must be an object`);
  }
  return value as Record<string, unknown>;
}

function boundedString(value: unknown, name: string, maxLength: number): string {
  const result = string(value, name);
  if (result.length > maxLength) fail(`${name} is too long`);
  return result;
}

function string(value: unknown, name: string): string {
  if (typeof value !== 'string') fail(`${name} must be a string`);
  return value;
}

function boolean(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') fail(`${name} must be a boolean`);
  return value;
}

function finiteNumber(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${name} must be a finite number`);
  }
  return value;
}

function fail(message: string): never {
  throw new Error(`Invalid settings: ${message}`);
}
