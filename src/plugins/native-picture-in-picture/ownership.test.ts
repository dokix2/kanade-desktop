import { describe, expect, it } from 'vitest';

import { nativePipOwnershipTransition } from './ownership.js';

describe('nativePipOwnershipTransition', () => {
  it('starts and publishes when a renderer becomes the playback owner', () => {
    expect(nativePipOwnershipTransition(false, true, false)).toEqual({
      changed: true,
      start: true,
      stop: false,
      exitPictureInPicture: false,
      publish: true,
    });
  });

  it('stops and exits native PiP when its renderer loses ownership', () => {
    expect(nativePipOwnershipTransition(true, false, true)).toEqual({
      changed: true,
      start: false,
      stop: true,
      exitPictureInPicture: true,
      publish: false,
    });
  });

  it('does nothing when ownership has not changed', () => {
    expect(nativePipOwnershipTransition(true, true, true)).toEqual({
      changed: false,
      start: false,
      stop: false,
      exitPictureInPicture: false,
      publish: false,
    });
  });
});
