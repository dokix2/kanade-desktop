import { describe, expect, it, vi } from 'vitest';
import { createCleanupStack } from './cleanup-stack.js';

describe('cleanup stack', () => {
  it('disposes owned resources in reverse construction order', () => {
    const calls: string[] = [];
    const stack = createCleanupStack();
    stack.add(() => calls.push('first'));
    stack.add(undefined);
    stack.add(() => calls.push('last'));

    stack.dispose();

    expect(calls).toEqual(['last', 'first']);
  });

  it('is idempotent and still runs later cleanups when one throws', () => {
    const after = vi.fn();
    const stack = createCleanupStack();
    stack.add(after);
    stack.add(() => { throw new Error('broken cleanup'); });

    expect(() => stack.dispose()).toThrow('broken cleanup');
    expect(after).toHaveBeenCalledOnce();
    expect(() => stack.dispose()).not.toThrow();
  });
});
