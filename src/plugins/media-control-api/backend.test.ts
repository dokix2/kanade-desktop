import { describe, expect, it, vi } from 'vitest';
import type { BackendContext } from '../../types/plugins.js';
import { MediaControlBackend } from './backend.js';
import type { ObservedPlaybackState } from './types.js';
import type { MediaControlIntegrations } from './backend.js';

function context(): BackendContext {
  return {
    ipc: {
      send: vi.fn(),
      handle: vi.fn().mockReturnValue(vi.fn()),
      on: vi.fn().mockReturnValue(vi.fn()),
    },
    window: {} as Electron.BrowserWindow,
  };
}

describe('MediaControlBackend integration commands', () => {
  it('publishes independent native and YouTube PiP state and applies idempotent PiP commands', async () => {
    let active = false;
    const setNativePictureInPictureEnabled = vi.fn(async (enabled: boolean) => { active = enabled; });
    const backend = new MediaControlBackend(
      context(),
      '/tmp/kanade-media-control-test.sock',
      integrations({
        getNativePictureInPictureState: () => ({
          active,
          available: true,
          youtubeMiniplayer: true,
          reason: null,
        }),
        setNativePictureInPictureEnabled,
      }),
    );

    expect(backend.state.presentation).toEqual({
      nativePictureInPicture: { active: false, available: true, reason: null },
      youtubeMiniplayer: true,
    });
    await backend.handleCommand({
      protocolVersion: 1,
      type: 'command',
      requestId: 'pip-on',
      command: 'set-native-picture-in-picture',
      enabled: true,
    });
    expect(setNativePictureInPictureEnabled).toHaveBeenCalledWith(true);
    expect(backend.state.presentation.nativePictureInPicture.active).toBe(true);
  });

  it('delegates Discord settings instead of importing another plugin backend', async () => {
    let enabled = false;
    const setDiscordEnabled = vi.fn((next: boolean) => { enabled = next; });
    const backend = new MediaControlBackend(
      context(),
      '/tmp/kanade-media-control-test.sock',
      integrations({
        getDiscordEnabled: () => enabled,
        setDiscordEnabled,
      }),
    );

    await backend.handleCommand({
      protocolVersion: 1,
      type: 'command',
      requestId: 'test-request',
      command: 'set-discord-enabled',
      enabled: true,
    });

    expect(setDiscordEnabled).toHaveBeenCalledWith(true);
    expect(backend.state.integrations.discordEnabled).toBe(true);
  });

  it('publishes shared server metadata, channel details, status, and source observation time', async () => {
    const metadata = {
      resolve: vi.fn(async () => ({
        kind: 'db' as const,
        title: '서버 제목',
        canonicalTitle: '原題',
        artists: '표시 아티스트 (Artist)',
        artistCredits: [{ publicId: 'artist-1', name: '표시 아티스트', originalName: 'Artist', role: 'vocal' }],
        channel: { externalId: 'UC123', name: 'YouTube Channel', url: 'https://youtube.com/channel/UC123' },
        originUrl: 'https://youtube.com/watch?v=origin',
        thumbnailUrl: 'https://img/thumb.jpg',
        videoUrl: 'https://youtube.com/watch?v=video-1',
      })),
      invalidate: vi.fn(),
      invalidateAll: vi.fn(),
    };
    const backend = new MediaControlBackend(
      context(),
      '/tmp/kanade-media-control-test.sock',
      integrations({ getDiscordEnabled: () => true }),
      metadata,
    );

    await backend.updatePlayback(observed());

    expect(backend.state.observedAt).toBe(1234);
    expect(backend.state.playback).toMatchObject({
      status: 'playing',
      title: '서버 제목',
      artist: '표시 아티스트 (Artist)',
      artworkUrl: 'https://img/thumb.jpg',
      metadata: {
        source: 'server',
        canonicalTitle: '原題',
        channel: { externalId: 'UC123', name: 'YouTube Channel' },
        artistCredits: [{ publicId: 'artist-1', role: 'vocal' }],
      },
    });
  });

  it('distinguishes ended playback from paused playback', async () => {
    const backend = new MediaControlBackend(
      context(),
      '/tmp/kanade-media-control-test.sock',
      integrations(),
    );

    await backend.updatePlayback(observed({ playing: false, paused: false, ended: true }));
    expect(backend.state.playback.status).toBe('ended');
  });

  it('waits for the renderer result and rejects commands that were not applied', async () => {
    const ctx = context();
    const backend = new MediaControlBackend(
      ctx,
      '/tmp/kanade-media-control-test.sock',
      integrations(),
    );
    const result = backend.handleCommand({
      protocolVersion: 1,
      type: 'command',
      requestId: 'client-request',
      command: 'next',
    });
    const envelope = (ctx.ipc.send as ReturnType<typeof vi.fn>).mock.calls[0][1] as { commandId: string };

    backend.handleRendererCommandResult({
      commandId: envelope.commandId,
      ok: false,
      error: 'Next track is unavailable.',
    });

    await expect(result).rejects.toThrow('Next track is unavailable.');
  });

  it('routes playback commands through the canonical coordinator when configured', async () => {
    const execute = vi.fn(async () => ({ ok: true as const }));
    const coordinator = {
      current: { owner: null, state: null, revision: 0 },
      execute,
      subscribe: vi.fn(() => vi.fn()),
    };
    const backend = new MediaControlBackend(
      context(),
      '/tmp/kanade-media-control-test.sock',
      integrations(),
      undefined,
      coordinator,
    );

    await backend.handleCommand({
      protocolVersion: 1,
      type: 'command',
      requestId: 'canonical-next',
      command: 'next',
    });

    expect(execute).toHaveBeenCalledWith({ command: 'next' });
  });

  it('invalidates shared metadata and refreshes the current playback without waiting for progress', async () => {
    let title = 'Before';
    const metadata = {
      resolve: vi.fn(async () => ({
        kind: 'db' as const,
        title,
        canonicalTitle: title,
        artists: 'Artist',
        artistCredits: [],
        channel: { externalId: null, name: 'Channel', url: null },
        originUrl: null,
        thumbnailUrl: 'thumb',
        videoUrl: 'video',
      })),
      invalidate: vi.fn(),
      invalidateAll: vi.fn(),
    };
    const backend = new MediaControlBackend(
      context(),
      '/tmp/kanade-media-control-test.sock',
      integrations(),
      metadata,
    );
    await backend.updatePlayback(observed());
    title = 'After';

    await backend.invalidateMetadata({ videoId: 'video-1' });

    expect(metadata.invalidate).toHaveBeenCalledWith('video-1');
    expect(backend.state.playback.title).toBe('After');
  });

  it('publishes integration changes even while playback is paused', () => {
    let enabled = false;
    const backend = new MediaControlBackend(
      context(),
      '/tmp/kanade-media-control-test.sock',
      integrations({ getDiscordEnabled: () => enabled }),
    );
    const revision = backend.state.revision;
    enabled = true;
    backend.refreshIntegrations();
    expect(backend.state.integrations.discordEnabled).toBe(true);
    expect(backend.state.revision).toBe(revision + 1);
  });
});

function integrations(overrides: Partial<MediaControlIntegrations> = {}): MediaControlIntegrations {
  return {
    getDiscordEnabled: () => false,
    setDiscordEnabled: vi.fn(),
    getNativePictureInPictureState: () => ({
      active: false,
      available: false,
      youtubeMiniplayer: false,
      reason: 'no-active-video',
    }),
    setNativePictureInPictureEnabled: vi.fn(),
    ...overrides,
  };
}

function observed(overrides: Partial<ObservedPlaybackState> = {}): ObservedPlaybackState {
  return {
    videoId: 'video-1',
    url: 'https://youtube.com/watch?v=video-1',
    title: 'DOM title',
    artist: 'DOM channel',
    channelId: null,
    channelUrl: null,
    uiLang: 'ko',
    playing: true,
    paused: false,
    ended: false,
    positionSeconds: 10,
    durationSeconds: 100,
    isLive: false,
    loopEnabled: false,
    canPrevious: true,
    canNext: true,
    observedAt: 1234,
    ...overrides,
  };
}
