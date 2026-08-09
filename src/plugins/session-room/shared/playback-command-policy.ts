import type { PermissionMode } from './types.js';

export type SessionPlaybackRole = 'solo' | 'host' | 'guest';
export type SessionPlaybackCommandOrigin = 'local' | 'host-sync';

export type SessionPlaybackCommandDecision =
  | Readonly<{ action: 'apply-local' }>
  | Readonly<{ action: 'request-host' }>
  | Readonly<{ action: 'reject'; error: 'SESSION_PLAYBACK_HOST_ONLY' }>;

export function decideSessionPlaybackCommand(args: {
  role: SessionPlaybackRole;
  permission: PermissionMode;
  origin: SessionPlaybackCommandOrigin;
}): SessionPlaybackCommandDecision {
  if (args.role !== 'guest' || args.origin === 'host-sync') {
    return { action: 'apply-local' };
  }
  if (args.permission === 'all') return { action: 'request-host' };
  return { action: 'reject', error: 'SESSION_PLAYBACK_HOST_ONLY' };
}
