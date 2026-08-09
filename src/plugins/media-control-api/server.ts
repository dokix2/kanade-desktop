import { chmod, lstat, mkdir, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createServer, type Server, type Socket } from 'node:net';

import {
  decodeMediaControlCommand,
  encodeMediaControlMessage,
  MEDIA_CONTROL_PROTOCOL_VERSION,
  type MediaControlCommand,
  type MediaControlState,
} from './protocol.js';

const MAX_BUFFER_BYTES = 64 * 1024;

export type MediaControlServerOptions = Readonly<{
  socketPath: string;
  getState: () => MediaControlState;
  onCommand: (command: MediaControlCommand) => void | Promise<void>;
  onError?: (error: unknown) => void;
}>;

export class MediaControlServer {
  private server: Server | undefined;
  private readonly clients = new Set<Socket>();

  constructor(private readonly options: MediaControlServerOptions) {}

  get connectedClients(): number { return this.clients.size; }

  async start(): Promise<void> {
    if (this.server) return;
    await mkdir(dirname(this.options.socketPath), { recursive: true });
    await removeStaleSocket(this.options.socketPath);
    const server = createServer((socket) => this.accept(socket));
    this.server = server;
    server.on('error', (error) => this.options.onError?.(error));
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => { server.off('listening', onListening); reject(error); };
      const onListening = () => { server.off('error', onError); resolve(); };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(this.options.socketPath);
    });
    await chmod(this.options.socketPath, 0o600);
  }

  broadcast(state: MediaControlState = this.options.getState()): void {
    const encoded = encodeMediaControlMessage(state);
    for (const client of this.clients) {
      if (!client.destroyed) client.write(encoded);
    }
  }

  async stop(): Promise<void> {
    for (const client of this.clients) client.destroy();
    this.clients.clear();
    const server = this.server;
    this.server = undefined;
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await removeStaleSocket(this.options.socketPath);
  }

  private accept(socket: Socket): void {
    this.clients.add(socket);
    socket.setEncoding('utf8');
    socket.write(encodeMediaControlMessage(this.options.getState()));
    let buffer = '';
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      if (Buffer.byteLength(buffer) > MAX_BUFFER_BYTES) {
        this.writeError(socket, undefined, 'invalid-message', 'Message buffer is too large.');
        socket.destroy();
        return;
      }
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) void this.handleLine(socket, line);
        newline = buffer.indexOf('\n');
      }
    });
    const cleanup = () => this.clients.delete(socket);
    socket.once('close', cleanup);
    socket.once('error', (error) => {
      cleanup();
      if (!isExpectedClientDisconnect(error)) this.options.onError?.(error);
    });
  }

  private async handleLine(socket: Socket, line: string): Promise<void> {
    let command: MediaControlCommand;
    try {
      command = decodeMediaControlCommand(line);
    } catch (error) {
      this.writeError(
        socket,
        requestIdFrom(line),
        'invalid-message',
        error instanceof Error ? error.message : String(error),
      );
      return;
    }
    try {
      await this.options.onCommand(command);
      socket.write(encodeMediaControlMessage({
        protocolVersion: MEDIA_CONTROL_PROTOCOL_VERSION,
        type: 'ack',
        requestId: command.requestId,
      }));
      if (command.command === 'get-state') {
        socket.write(encodeMediaControlMessage(this.options.getState()));
      }
    } catch (error) {
      this.writeError(
        socket,
        command.requestId,
        'command-failed',
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  private writeError(
    socket: Socket,
    requestId: string | undefined,
    code: 'invalid-message' | 'command-failed',
    message: string,
  ): void {
    socket.write(encodeMediaControlMessage({
      protocolVersion: MEDIA_CONTROL_PROTOCOL_VERSION,
      type: 'error',
      ...(requestId === undefined ? {} : { requestId }),
      code,
      message,
    }));
  }
}

function isExpectedClientDisconnect(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return code === 'EPIPE' || code === 'ECONNRESET';
}

async function removeStaleSocket(socketPath: string): Promise<void> {
  try {
    const stat = await lstat(socketPath);
    if (!stat.isSocket()) throw new Error(`Refusing to replace non-socket path "${socketPath}".`);
    await unlink(socketPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

function requestIdFrom(line: string): string | undefined {
  try {
    const parsed = JSON.parse(line) as { requestId?: unknown };
    return typeof parsed.requestId === 'string' && parsed.requestId.length <= 128
      ? parsed.requestId
      : undefined;
  } catch {
    return undefined;
  }
}
