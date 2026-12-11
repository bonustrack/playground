export const EFFECTS_TASK = 'effects';

const EMPTY: ReadonlySet<string> = new Set();

interface Store<T> {
  get: () => T;
  set: (next: T) => void;
  subscribe: (listener: () => void) => () => void;
}

function store<T>(initial: T, same: (a: T, b: T) => boolean = Object.is): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (same(value, next)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...b].every((value) => a.has(value));

export const pendingEffects = store<ReadonlySet<string>>(EMPTY, sameSet);
export const failedEffects = store<ReadonlySet<string>>(EMPTY, sameSet);

interface ShownCamera {
  stream: MediaStream | null;
  on: boolean;
}

export const shownCamera = store<ShownCamera>({ stream: null, on: false }, (a, b) => a.stream === b.stream && a.on === b.on);

export const setPendingEffects = (next: Iterable<string>): void => {
  const values = new Set(next);
  pendingEffects.set(values.size === 0 ? EMPTY : values);
};

export const setFailedEffects = (next: Iterable<string>): void => {
  const values = new Set(next);
  failedEffects.set(values.size === 0 ? EMPTY : values);
};

export const retryRequests = store<number>(0);

export const retryFailedEffects = (): void => {
  retryRequests.set(retryRequests.get() + 1);
};
