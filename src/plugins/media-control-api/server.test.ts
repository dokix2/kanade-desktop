import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConnection, type Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MEDIA_CONTROL_PROTOCOL_VERSION, type MediaControlState } from './protocol.js';
import { MediaControlServer } from './server.js';

const cleanupPaths: string[] = [];

afterEach(async () => {
  await Promise.all(cleanupPaths.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe('MediaControlServer', () => {
  it('sends initial state and accepts a command over a private Unix socket', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kanade-media-control-'));
    cleanupPaths.push(dir);
    const socketPath = join(dir, 'media-control.sock');
    const onCommand = vi.fn();
    const server = new MediaControlServer({ socketPath, getState: state, onCommand });
    await server.start();

    expect((await stat(socketPath)).mode & 0o777).toBe(0o600);
    const client = createConnection(socketPath);
    const lines = lineReader(client);
    expect(await lines.next()).toMatchObject({ type: 'state', revision: 1 });

    client.write(`${JSON.stringify({
      protocolVersion: 1,
      type: 'command',
      requestId: 'toggle-1',
      command: 'toggle-playback',
    })}\n`);
    expect(await lines.next()).toEqual({
      protocolVersion: 1,
      type: 'ack',
      requestId: 'toggle-1',
    });
    expect(onCommand).toHaveBeenCalledWith(expect.objectContaining({ command: 'toggle-playback' }));

    client.destroy();
    await server.stop();
  });

  it('isolates invalid commands and broadcasts state to connected clients', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kanade-media-control-'));
    cleanupPaths.push(dir);
    const socketPath = join(dir, 'media-control.sock');
    const server = new MediaControlServer({ socketPath, getState: state, onCommand: vi.fn() });
    await server.start();
    const client = createConnection(socketPath);
    const lines = lineReader(client);
    await lines.next();

    client.write('{"requestId":"bad"}\n');
    expect(await lines.next()).toMatchObject({ type: 'error', requestId: 'bad', code: 'invalid-message' });

    server.broadcast({ ...state(), revision: 2 });
    expect(await lines.next()).toMatchObject({ type: 'state', revision: 2 });
    client.destroy();
    await server.stop();
  });

  it('refuses to overwrite a non-socket path', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kanade-media-control-'));
    cleanupPaths.push(dir);
    const socketPath = join(dir, 'media-control.sock');
    await import('node:fs/promises').then(({ writeFile }) => writeFile(socketPath, 'keep'));
    const server = new MediaControlServer({ socketPath, getState: state, onCommand: vi.fn() });
    await expect(server.start()).rejects.toThrow(/Refusing to replace non-socket/);
    expect(await readFile(socketPath, 'utf8')).toBe('keep');
  });

  it('treats a client EPIPE as a normal disconnect instead of a server error', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kanade-media-control-'));
    cleanupPaths.push(dir);
    const socketPath = join(dir, 'media-control.sock');
    const onError = vi.fn();
    const server = new MediaControlServer({
      socketPath,
      getState: state,
      onCommand: vi.fn(),
      onError,
    });
    await server.start();
    const client = createConnection(socketPath);
    const lines = lineReader(client);
    await lines.next();
    const accepted = [...(server as unknown as { clients: Set<Socket> }).clients][0]!;

    accepted.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));

    expect(server.connectedClients).toBe(0);
    expect(onError).not.toHaveBeenCalled();
    client.destroy();
    await server.stop();
  });
});

function state(): MediaControlState {
  return {
    protocolVersion: MEDIA_CONTROL_PROTOCOL_VERSION,
    type: 'state',
    revision: 1,
    observedAt: 1,
    playback: {
      available: false,
      status: 'unavailable',
      videoId: null,
      title: '',
      artist: '',
      artworkUrl: null,
      playing: false,
      positionSeconds: 0,
      durationSeconds: null,
      isLive: false,
      loopEnabled: false,
      canPrevious: false,
      canNext: false,
      metadata: null,
    },
    presentation: {
      nativePictureInPicture: {
        active: false,
        available: false,
        reason: 'no-active-video',
      },
      youtubeMiniplayer: false,
    },
    integrations: { discordEnabled: false },
  };
}

function lineReader(socket: NodeJS.ReadableStream): { next: () => Promise<Record<string, unknown>> } {
  let buffer = '';
  const waiting: Array<(value: Record<string, unknown>) => void> = [];
  const queued: Record<string, unknown>[] = [];
  socket.setEncoding?.('utf8');
  socket.on('data', (chunk: string) => {
    buffer += chunk;
    let newline = buffer.indexOf('\n');
    while (newline >= 0) {
      const value = JSON.parse(buffer.slice(0, newline)) as Record<string, unknown>;
      buffer = buffer.slice(newline + 1);
      const resolve = waiting.shift();
      if (resolve) resolve(value); else queued.push(value);
      newline = buffer.indexOf('\n');
    }
  });
  return {
    next: () => {
      const value = queued.shift();
      return value ? Promise.resolve(value) : new Promise((resolve) => waiting.push(resolve));
    },
  };
}
