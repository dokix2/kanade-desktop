import { describe, expect, it } from 'vitest';

import { decideSessionPlaybackCommand } from './playback-command-policy.js';

describe('decideSessionPlaybackCommand', () => {
  it('keeps solo and host commands local', () => {
    expect(decideSessionPlaybackCommand({ role: 'solo', permission: 'playlist', origin: 'local' }))
      .toEqual({ action: 'apply-local' });
    expect(decideSessionPlaybackCommand({ role: 'host', permission: 'host-only', origin: 'local' }))
      .toEqual({ action: 'apply-local' });
  });

  it('allows a guest to apply only authoritative host synchronization locally', () => {
    expect(decideSessionPlaybackCommand({ role: 'guest', permission: 'host-only', origin: 'host-sync' }))
      .toEqual({ action: 'apply-local' });
  });

  it.each(['host-only', 'playlist'] as const)(
    'rejects guest playback commands under %s permission',
    (permission) => {
      expect(decideSessionPlaybackCommand({ role: 'guest', permission, origin: 'local' }))
        .toEqual({ action: 'reject', error: 'SESSION_PLAYBACK_HOST_ONLY' });
    },
  );

  it('forwards guest commands to the host under all permission', () => {
    expect(decideSessionPlaybackCommand({ role: 'guest', permission: 'all', origin: 'local' }))
      .toEqual({ action: 'request-host' });
  });
});
