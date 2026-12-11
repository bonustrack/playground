import type { LockTask } from './lockTasks';

interface Pending {
  resolve: (result: string[]) => void;
  reject: (error: Error) => void;
}

export interface LockClient {
  run: (task: LockTask) => Promise<string[]>;
  stop: () => void;
}

export function createLockClient(): LockClient {
  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('./lock.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    worker = null;
  }
  const pending = new Map<number, Pending>();
  let nextId = 1;
  if (worker) {
    worker.onmessage = (event: MessageEvent<{ id: number; result?: string[]; error?: string }>) => {
      const job = pending.get(event.data.id);
      if (!job) return;
      pending.delete(event.data.id);
      if (event.data.result) job.resolve(event.data.result);
      else job.reject(new Error(event.data.error ?? 'lock task failed'));
    };
    worker.onerror = () => {
      for (const job of pending.values()) job.reject(new Error('lock worker failed'));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return {
    run(task: LockTask): Promise<string[]> {
      if (!worker) return import('./lockTasks').then(({ runLockTask }) => runLockTask(task));
      const id = nextId++;
      const active = worker;
      return new Promise<string[]>((resolve, reject) => {
        pending.set(id, { resolve, reject });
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
