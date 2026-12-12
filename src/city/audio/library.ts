import { renderSound, soundKey } from './bank';

export interface LibraryStats {
  ready: number;
  pending: number;
  failed: number;
  samples: number;
  worker: boolean;
}

export interface Library {
  readonly rate: number;
  get: (name: string, variant?: number) => AudioBuffer | null;
  pick: (name: string, variants: number) => AudioBuffer | null;
  want: (name: string, variants?: number) => void;
  whenReady: (names: readonly string[], timeoutMs: number) => Promise<void>;
  setRate: (rate: number) => void;
  stats: () => LibraryStats;
  dispose: () => void;
}

interface Job {
  name: string;
  variant: number;
}

interface Reply {
  id: number;
  channels?: Float32Array[];
  rate?: number;
  error?: string;
}

function isReply(value: unknown): value is Reply {
  return typeof value === 'object' && value !== null && typeof (value as Reply).id === 'number';
}

export function createLibrary(initialRate: number): Library {
  let rate = initialRate;
  let disposed = false;
  const buffers = new Map<string, AudioBuffer>();
  const pending = new Set<string>();
  const failed = new Set<string>();
  const waiters = new Set<() => void>();
  const lastVariant = new Map<string, number>();
  const requests = new Map<number, Job>();
  const fallback: Job[] = [];
  let nextId = 1;
  let fallbackTimer = 0;
  let worker: Worker | null = null;

  const settle = (): void => {
    for (const waiter of [...waiters]) waiter();
  };

  const store = (job: Job, channels: Float32Array[], sampleRate: number): void => {
    const key = soundKey(job.name, job.variant);
    pending.delete(key);
    if (job.name.startsWith('ir.') && sampleRate !== rate) {
      request(job.name, job.variant);
      return;
    }
    const first = channels[0];
    if (!first || first.length === 0) {
      failed.add(key);
      return;
    }
    try {
      const buffer = new AudioBuffer({ length: first.length, numberOfChannels: channels.length, sampleRate });
      for (const [channel, data] of channels.entries()) buffer.copyToChannel(data as Float32Array<ArrayBuffer>, channel);
      buffers.set(key, buffer);
    } catch {
      failed.add(key);
    }
  };

  const renderHere = (): void => {
    fallbackTimer = 0;
    const job = fallback.shift();
    if (!job || disposed) return;
    const rendered = (() => {
      try {
        return renderSound(job.name, job.variant, rate);
      } catch {
        return null;
      }
    })();
    if (rendered) store(job, rendered.channels, rendered.rate);
    else {
      pending.delete(soundKey(job.name, job.variant));
      failed.add(soundKey(job.name, job.variant));
    }
    settle();
    if (fallback.length > 0) fallbackTimer = window.setTimeout(renderHere, 24);
  };

  const queueHere = (job: Job): void => {
    fallback.push(job);
    if (!fallbackTimer) fallbackTimer = window.setTimeout(renderHere, 24);
  };

  const failWorker = (): void => {
    if (!worker) return;
    worker.terminate();
    worker = null;
    for (const job of requests.values()) queueHere(job);
    requests.clear();
  };

  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<unknown>) => {
      if (!isReply(event.data)) return;
      const job = requests.get(event.data.id);
      if (!job) return;
      requests.delete(event.data.id);
      if (event.data.channels && event.data.rate) store(job, event.data.channels, event.data.rate);
      else {
        pending.delete(soundKey(job.name, job.variant));
        failed.add(soundKey(job.name, job.variant));
      }
      settle();
    };
    worker.onerror = (event) => {
      event.preventDefault();
      failWorker();
    };
  } catch {
    worker = null;
  }

  const request = (name: string, variant: number): void => {
    const key = soundKey(name, variant);
    if (disposed || buffers.has(key) || pending.has(key) || failed.has(key)) return;
    pending.add(key);
    const job = { name, variant };
    if (worker) {
      const id = nextId++;
      requests.set(id, job);
      worker.postMessage({ id, name, variant, rate });
    } else queueHere(job);
  };

  const library: Library = {
    get rate() {
      return rate;
    },
    get: (name, variant = 0) => {
      const buffer = buffers.get(soundKey(name, variant));
      if (buffer) return buffer;
      request(name, variant);
      return null;
    },
    pick: (name, variants) => {
      const count = Math.max(1, variants);
      const previous = lastVariant.get(name) ?? -1;
      let choice = Math.floor(Math.random() * count);
      if (count > 1 && choice === previous) choice = (choice + 1 + Math.floor(Math.random() * (count - 1))) % count;
      for (let step = 0; step < count; step++) {
        const variant = (choice + step) % count;
        const buffer = buffers.get(soundKey(name, variant));
        if (buffer) {
          lastVariant.set(name, variant);
          for (let other = 0; other < count; other++) request(name, other);
          return buffer;
        }
      }
      for (let other = 0; other < count; other++) request(name, other);
      return null;
    },
    want: (name, variants = 1) => {
      for (let variant = 0; variant < variants; variant++) request(name, variant);
    },
    whenReady: (names, timeoutMs) =>
      new Promise<void>((resolve) => {
        const done = (): boolean => names.every((name) => buffers.has(soundKey(name, 0)) || failed.has(soundKey(name, 0)) || disposed);
        for (const name of names) request(name, 0);
        if (done()) {
          resolve();
          return;
        }
        const timer = window.setTimeout(finish, timeoutMs);
        function check(): void {
          if (done()) finish();
        }
        function finish(): void {
          window.clearTimeout(timer);
          waiters.delete(check);
          resolve();
        }
        waiters.add(check);
      }),
    setRate: (next) => {
      if (next === rate) return;
      rate = next;
      for (const key of [...buffers.keys()]) if (key.startsWith('ir.')) buffers.delete(key);
      for (const key of [...failed]) if (key.startsWith('ir.')) failed.delete(key);
    },
    stats: () => {
      let samples = 0;
      for (const buffer of buffers.values()) samples += buffer.length * buffer.numberOfChannels;
      return { ready: buffers.size, pending: pending.size, failed: failed.size, samples, worker: worker !== null };
    },
    dispose: () => {
      disposed = true;
      worker?.terminate();
      worker = null;
      window.clearTimeout(fallbackTimer);
      fallback.length = 0;
      requests.clear();
      buffers.clear();
      pending.clear();
      failed.clear();
      lastVariant.clear();
      settle();
      waiters.clear();
    },
  };
  return library;
}
