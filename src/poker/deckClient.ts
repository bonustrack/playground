import type { DeckResult, DeckTask } from './deckTasks';

interface Pending {
  resolve: (result: DeckResult) => void;
  reject: (error: Error) => void;
}

export interface DeckClient {
  run: <T extends DeckResult>(task: DeckTask) => Promise<T>;
  stop: () => void;
}

export function createDeckClient(): DeckClient {
  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('./deck.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    worker = null;
  }
  const pending = new Map<number, Pending>();
  let nextId = 1;
  if (worker) {
    worker.onmessage = (event: MessageEvent<{ id: number; result?: DeckResult; error?: string }>) => {
      const job = pending.get(event.data.id);
      if (!job) return;
      pending.delete(event.data.id);
      if (event.data.result) job.resolve(event.data.result);
      else job.reject(new Error(event.data.error ?? 'deck task failed'));
    };
    worker.onerror = () => {
      for (const job of pending.values()) job.reject(new Error('deck worker failed'));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return {
    run<T extends DeckResult>(task: DeckTask): Promise<T> {
      if (!worker) return import('./deckTasks').then(({ runDeckTask }) => runDeckTask(task) as T);
      const id = nextId++;
      const active = worker;
      return new Promise<T>((resolve, reject) => {
        pending.set(id, { resolve: resolve as (result: DeckResult) => void, reject });
        active.postMessage({ id, task });
      });
    },
    stop() {
      worker?.terminate();
      worker = null;
      for (const job of pending.values()) job.reject(new Error('stopped'));
      pending.clear();
    },
  };
}
