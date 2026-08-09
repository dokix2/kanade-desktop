import type { PlaybackMetadataProvider } from '../../lib/playback/playback-metadata-service.js';
import type { BackendContext } from '../../types/plugins.js';
import type {
  MetadataInvalidation,
  SystemMetadataRequest,
  SystemMetadataResponse,
} from './types.js';

/** Resolves presentation metadata in main so every media consumer shares one cache. */
export class SystemMediaSessionBackend {
  private readonly disposers: Array<() => void> = [];
  private latestRequest = 0;

  constructor(
    private readonly ctx: BackendContext,
    private readonly metadataProvider: PlaybackMetadataProvider,
  ) {}

  start(): void {
    const resolveListener = (reply: (response: SystemMetadataResponse) => void, request: SystemMetadataRequest) => {
      void this.resolve(request, reply).catch((error) => {
        console.warn('[system-media-session] metadata resolution failed', error);
      });
    };
    this.disposers.push(
      this.ctx.ipc.onFromRenderer
        ? this.ctx.ipc.onFromRenderer('resolve-metadata', (source, ...args) => {
            resolveListener(
              (response) => source.send('metadata-resolved', response),
              args[0] as SystemMetadataRequest,
            );
          })
        : this.ctx.ipc.on('resolve-metadata', (...args) => {
            resolveListener(
              (response) => this.ctx.ipc.send('metadata-resolved', response),
              args[0] as SystemMetadataRequest,
            );
          }),
      this.ctx.ipc.on('metadata-invalidated', (...args) => {
        this.invalidate(args[0] as MetadataInvalidation);
      }),
    );
  }

  stop(): void {
    this.latestRequest += 1;
    for (const dispose of this.disposers.splice(0).reverse()) dispose();
  }

  async resolve(
    request: SystemMetadataRequest,
    reply: (response: SystemMetadataResponse) => void = (response) => {
      this.ctx.ipc.send('metadata-resolved', response);
    },
  ): Promise<void> {
    const sequence = ++this.latestRequest;
    const metadata = await this.metadataProvider.resolve(request.input);
    if (sequence !== this.latestRequest) return;
    const response: SystemMetadataResponse = {
      requestId: request.requestId,
      videoId: request.input.videoId,
      uiLang: request.input.uiLang,
      metadata,
    };
    reply(response);
  }

  invalidate(request: MetadataInvalidation): void {
    this.latestRequest += 1;
    if (request.all) this.metadataProvider.invalidateAll();
    else if (request.videoId) this.metadataProvider.invalidate(request.videoId);
  }
}
