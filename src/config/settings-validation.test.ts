import { describe, expect, it } from 'vitest';

import { parseSettingsInput } from './settings-validation.js';

const valid = {
  adminApiKey: 'secret',
  apiBase: 'https://api.example.com/api/v1',
  presence: {
    enabled: true,
    autoReconnect: true,
    activityTimeoutMinutes: 10,
    titleLanguage: 'uilang',
  },
  locale: 'ko',
  session: { displayName: 'Dong' },
};

describe('settings input validation', () => {
  it('preserves a valid settings payload', () => {
    expect(parseSettingsInput(valid)).toEqual(valid);
  });

  it.each([
    null,
    {},
    { ...valid, adminApiKey: 123 },
    { ...valid, apiBase: 'javascript:alert(1)' },
    { ...valid, locale: 'invalid' },
    { ...valid, presence: { ...valid.presence, activityTimeoutMinutes: -1 } },
    { ...valid, presence: { ...valid.presence, activityTimeoutMinutes: 241 } },
    { ...valid, presence: { ...valid.presence, titleLanguage: 'other' } },
    { ...valid, session: { displayName: 123 } },
  ])('rejects malformed input: %j', (input) => {
    expect(() => parseSettingsInput(input)).toThrow(/settings/i);
  });
});
