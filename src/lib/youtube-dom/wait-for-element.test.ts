// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitForElement } from './wait-for-element.js';

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('waitForElement', () => {
  it('returns an element that already exists', async () => {
    const button = document.createElement('button');
    button.id = 'ready';
    document.body.append(button);

    await expect(waitForElement('#ready')).resolves.toBe(button);
  });

  it('resolves when a matching element is inserted later', async () => {
    const waiting = waitForElement('#later', { timeoutMs: 1_000 });
    const element = document.createElement('div');
    element.id = 'later';
    document.body.append(element);

    await expect(waiting).resolves.toBe(element);
  });

  it('can observe YouTube attribute-only DOM transitions', async () => {
    const element = document.createElement('div');
    document.body.append(element);
    const waiting = waitForElement('.selected', {
      timeoutMs: 1_000,
      observeAttributes: true,
    });

    element.className = 'selected';

    await expect(waiting).resolves.toBe(element);
  });

  it('resolves null after the timeout', async () => {
    vi.useFakeTimers();
    const waiting = waitForElement('#missing', { timeoutMs: 250 });

    await vi.advanceTimersByTimeAsync(250);

    await expect(waiting).resolves.toBeNull();
  });

  it('resolves null when its owner is disposed', async () => {
    const controller = new AbortController();
    const waiting = waitForElement('#never', {
      timeoutMs: 10_000,
      signal: controller.signal,
    });

    controller.abort();

    await expect(waiting).resolves.toBeNull();
  });
});
