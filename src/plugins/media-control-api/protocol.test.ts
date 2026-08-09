import { describe, expect, it } from 'vitest';

import {
  decodeMediaControlCommand,
  MEDIA_CONTROL_PROTOCOL_VERSION,
} from './protocol.js';

describe('media control protocol', () => {
  it.each(['get-state', 'toggle-playback', 'previous', 'next'] as const)(
    'decodes %s',
    (command) => {
      expect(decodeMediaControlCommand(JSON.stringify({
        protocolVersion: MEDIA_CONTROL_PROTOCOL_VERSION,
        type: 'command',
        requestId: 'request-1',
        command,
      }))).toEqual({
        protocolVersion: MEDIA_CONTROL_PROTOCOL_VERSION,
        type: 'command',
        requestId: 'request-1',
        command,
      });
    },
  );

  it('decodes bounded seek and boolean toggle commands', () => {
    expect(decodeMediaControlCommand(JSON.stringify({
      protocolVersion: 1,
      type: 'command',
      requestId: 'seek',
      command: 'seek-relative',
      offsetSeconds: -10,
    }))).toMatchObject({ command: 'seek-relative', offsetSeconds: -10 });
    expect(decodeMediaControlCommand(JSON.stringify({
      protocolVersion: 1,
      type: 'command',
      requestId: 'loop',
      command: 'set-loop',
      enabled: true,
    }))).toMatchObject({ command: 'set-loop', enabled: true });
    expect(decodeMediaControlCommand(JSON.stringify({
      protocolVersion: 1,
      type: 'command',
      requestId: 'discord',
      command: 'set-discord-enabled',
      enabled: false,
    }))).toMatchObject({ command: 'set-discord-enabled', enabled: false });
    expect(decodeMediaControlCommand(JSON.stringify({
      protocolVersion: 1,
      type: 'command',
      requestId: 'native-pip',
      command: 'set-native-picture-in-picture',
      enabled: true,
    }))).toMatchObject({ command: 'set-native-picture-in-picture', enabled: true });
  });

  it.each([
    'not json',
    '[]',
    JSON.stringify({ protocolVersion: 2, type: 'command', requestId: 'x', command: 'next' }),
    JSON.stringify({ protocolVersion: 1, type: 'command', requestId: '', command: 'next' }),
    JSON.stringify({ protocolVersion: 1, type: 'command', requestId: 'x', command: 'seek-relative', offsetSeconds: 0 }),
    JSON.stringify({ protocolVersion: 1, type: 'command', requestId: 'x', command: 'set-loop', enabled: 'yes' }),
  ])('rejects invalid message %s', (message) => {
    expect(() => decodeMediaControlCommand(message)).toThrow();
  });
});
