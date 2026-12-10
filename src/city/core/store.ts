import { useCallback, useRef, useSyncExternalStore } from 'react';

export interface Store<T> {
  get: () => T;
  set: (next: T | ((current: T) => T)) => void;
  patch: (partial: Partial<T>) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  const set = (next: T | ((current: T) => T)): void => {
    const resolved = typeof next === 'function' ? (next as (current: T) => T)(value) : next;
    if (Object.is(resolved, value)) return;
    value = resolved;
    for (const listener of [...listeners]) listener();
  };
  return {
    get: () => value,
    set,
    patch: (partial) => {
      let changed = false;
      for (const key of Object.keys(partial) as (keyof T)[]) {
        if (!Object.is(partial[key], value[key])) changed = true;
      }
      if (changed) set({ ...value, ...partial });
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}

function identity<T, S>(value: T): S {
  return value as unknown as S;
}

export function useStore<T, S = T>(store: Store<T>, select?: (value: T) => S): S {
  const pick: (value: T) => S = select ?? identity;
  const cache = useRef<{ source: T; pick: (value: T) => S; picked: S } | null>(null);
  const getSnapshot = useCallback((): S => {
    const source = store.get();
    const cached = cache.current;
    if (cached && Object.is(cached.source, source) && cached.pick === pick) return cached.picked;
    const picked = pick(source);
    const stable = cached && shallowEqual(cached.picked, picked) ? cached.picked : picked;
    cache.current = { source, pick, picked: stable };
    return stable;
  }, [pick, store]);
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
