import { waitForElement as waitForYouTubeElement } from '../../lib/youtube-dom/wait-for-element.js';

/** Admin-channel waits must also notice YouTube's class-only tab transitions. */
export function waitForElement(selector: string, timeout = 10_000): Promise<Element | null> {
  return waitForYouTubeElement(selector, {
    timeoutMs: timeout,
    observeAttributes: true,
  });
}
