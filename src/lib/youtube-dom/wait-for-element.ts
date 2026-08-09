export interface WaitForElementOptions {
  timeoutMs?: number;
  observeAttributes?: boolean;
  signal?: AbortSignal;
  root?: ParentNode;
}

/** Wait for YouTube's SPA DOM to expose an element, with lifecycle cancellation. */
export function waitForElement(
  selector: string,
  timeoutOrOptions: number | WaitForElementOptions = 10_000,
): Promise<Element | null> {
  const options = typeof timeoutOrOptions === 'number'
    ? { timeoutMs: timeoutOrOptions }
    : timeoutOrOptions;
  const {
    timeoutMs = 10_000,
    observeAttributes = false,
    signal,
    root = document,
  } = options;

  const existing = root.querySelector(selector);
  if (existing) return Promise.resolve(existing);
  if (signal?.aborted) return Promise.resolve(null);

  const observationTarget = root === document
    ? (document.body ?? document.documentElement)
    : root;
  if (!observationTarget) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (element: Element | null) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve(element);
    };
    const onAbort = () => finish(null);
    const observer = new MutationObserver(() => {
      const element = root.querySelector(selector);
      if (element) finish(element);
    });

    observer.observe(observationTarget as Node, {
      childList: true,
      subtree: true,
      ...(observeAttributes
        ? { attributes: true, attributeFilter: ['class'] }
        : {}),
    });
    timer = setTimeout(() => finish(null), timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
