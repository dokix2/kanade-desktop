export type Cleanup = () => void;

export interface CleanupStack {
  add(cleanup: Cleanup | undefined | void): void;
  dispose(): void;
}

/** Owns renderer resources and guarantees reverse-order, best-effort teardown. */
export function createCleanupStack(): CleanupStack {
  const cleanups: Cleanup[] = [];
  let disposed = false;

  return {
    add: (cleanup) => {
      if (typeof cleanup !== 'function') return;
      if (disposed) {
        cleanup();
        return;
      }
      cleanups.push(cleanup);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      const errors: unknown[] = [];
      for (const cleanup of cleanups.splice(0).reverse()) {
        try {
          cleanup();
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) throw new AggregateError(errors, 'Multiple cleanup operations failed.');
    },
  };
}
