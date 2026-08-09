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
    this.disposers.push(
      this.ctx.ipc.on('resolve-metadata', (...args) => {
        void this.resolve(args[0] as SystemMetadataRequest).catch((error) => {
          console.warn('[system-media-session] metadata resolution failed', error);
        });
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

  async resolve(request: SystemMetadataRequest): Promise<void> {
    const sequence = ++this.latestRequest;
    const metadata = await this.metadataProvider.resolve(request.input);
    if (sequence !== this.latestRequest) return;
    const response: SystemMetadataResponse = {
      requestId: request.requestId,
      videoId: request.input.videoId,
      uiLang: request.input.uiLang,
      metadata,
    };
    this.ctx.ipc.send('metadata-resolved', response);
  }

  invalidate(request: MetadataInvalidation): void {
    this.latestRequest += 1;
    if (request.all) this.metadataProvider.invalidateAll();
    else if (request.videoId) this.metadataProvider.invalidate(request.videoId);
  }
}
