import type { CityEvents, EventBus } from './types';

export function createEventBus(): EventBus {
  const listeners = new Map<keyof CityEvents, Set<(event: never) => void>>();
  return {
    on: (type, listener) => {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener as (event: never) => void);
      return () => {
        set.delete(listener as (event: never) => void);
      };
    },
    emit: (type, event) => {
      const set = listeners.get(type);
      if (!set) return;
      for (const listener of [...set]) {
        try {
          (listener as (value: typeof event) => void)(event);
        } catch (error) {
          console.error(`city event ${type} failed`, error);
        }
      }
    },
  };
}
