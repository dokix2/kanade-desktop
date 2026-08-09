import { describe, expect, it, vi } from 'vitest';

import {
  NativePictureInPictureController,
  NativePictureInPictureError,
  type NativePictureInPictureDocument,
} from './native-picture-in-picture.js';

describe('NativePictureInPictureController', () => {
  it('enters native PiP once for repeated enabled requests', async () => {
    const { controller, video, requestPictureInPicture } = fixture();

    const [first, second] = await Promise.all([
      controller.setEnabled(true),
      controller.setEnabled(true),
    ]);

    expect(requestPictureInPicture).toHaveBeenCalledOnce();
    expect(first.active).toBe(true);
    expect(second.active).toBe(true);
    expect(video).toBeDefined();
  });

  it('exits native PiP idempotently', async () => {
    const { controller, exitPictureInPicture } = fixture({ active: true });

    await expect(controller.setEnabled(false)).resolves.toMatchObject({ active: false });
    await expect(controller.setEnabled(false)).resolves.toMatchObject({ active: false });

    expect(exitPictureInPicture).toHaveBeenCalledOnce();
  });

  it('serializes conflicting requests and converges to the latest desired state', async () => {
    let finishEntry!: () => void;
    const entryGate = new Promise<void>((resolve) => { finishEntry = resolve; });
    const { controller, requestPictureInPicture, exitPictureInPicture } = fixture({ entryGate });

    const entering = controller.setEnabled(true);
    const exiting = controller.setEnabled(false);
    finishEntry();
    await Promise.all([entering, exiting]);

    expect(requestPictureInPicture).toHaveBeenCalledOnce();
    expect(exitPictureInPicture).toHaveBeenCalledOnce();
    expect(controller.state.active).toBe(false);
  });

  it.each([
    ['unsupported', { pictureInPictureEnabled: false }],
    ['no-active-video', { noVideo: true }],
    ['video-not-ready', { readyState: 0 }],
    ['disabled-by-video', { disablePictureInPicture: true }],
  ] as const)('reports a stable %s capability error', async (code, options) => {
    const { controller } = fixture(options);

    const error = await controller.setEnabled(true).catch((value: unknown) => value);

    expect(error).toBeInstanceOf(NativePictureInPictureError);
    expect(error).toMatchObject({ code });
    expect(controller.state).toMatchObject({ active: false, available: false, reason: code });
  });

  it('can enter native PiP from the YouTube miniplayer without changing its base mode', async () => {
    const { controller } = fixture({ youtubeMiniplayer: true });

    await controller.setEnabled(true);

    expect(controller.state).toMatchObject({
      active: true,
      youtubeMiniplayer: true,
    });
  });
});

type FixtureOptions = Readonly<{
  active?: boolean;
  entryGate?: Promise<void>;
  pictureInPictureEnabled?: boolean;
  noVideo?: boolean;
  readyState?: number;
  disablePictureInPicture?: boolean;
  youtubeMiniplayer?: boolean;
}>;

function fixture(options: FixtureOptions = {}) {
  let pictureInPictureElement: HTMLVideoElement | null = null;
  const exitPictureInPicture = vi.fn(async () => { pictureInPictureElement = null; });
  const requestPictureInPicture = vi.fn(async () => {
    await options.entryGate;
    pictureInPictureElement = video;
    return {} as PictureInPictureWindow;
  });
  const miniplayer = options.youtubeMiniplayer
    ? ({ classList: { contains: () => false } } as unknown as HTMLElement)
    : null;
  const video = {
    tagName: 'VIDEO',
    paused: false,
    ended: false,
    readyState: options.readyState ?? 4,
    disablePictureInPicture: options.disablePictureInPicture ?? false,
    requestPictureInPicture,
    closest: (selector: string) => selector === 'ytd-miniplayer' ? miniplayer : null,
  } as unknown as HTMLVideoElement;
  if (options.active) pictureInPictureElement = video;
  const doc = {
    location: new URL('https://www.youtube.com/watch?v=video-1'),
    pictureInPictureEnabled: options.pictureInPictureEnabled ?? true,
    get pictureInPictureElement() { return pictureInPictureElement; },
    exitPictureInPicture,
    querySelector: vi.fn((selector: string) => selector === 'video' && !options.noVideo ? video : null),
    querySelectorAll: vi.fn((selector: string) => {
      if (options.noVideo) return [];
      return selector.includes('video') ? [video] : [];
    }),
  } as unknown as NativePictureInPictureDocument;
  const controller = new NativePictureInPictureController(doc);
  return { controller, doc, video, requestPictureInPicture, exitPictureInPicture };
}
