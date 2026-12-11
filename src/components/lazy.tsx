import { use, type ComponentProps, type ComponentType } from 'react';

const ATTEMPTS = 3;
const FIRST_WAIT = 500;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function importWithRetry<T>(load: () => Promise<T>): Promise<T> {
  let failure: unknown = null;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    try {
      return await load();
    } catch (error) {
      failure = error;
      if (attempt < ATTEMPTS - 1) await wait(FIRST_WAIT * 2 ** attempt);
    }
  }
  throw failure;
}

let round = 0;

export function retryFailedLoads(): void {
  round += 1;
}

type Tracked<V> = Promise<V> & { status?: 'pending' | 'fulfilled' | 'rejected'; value?: V; reason?: unknown };

export function lazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>): T {
  let pending: Tracked<{ default: T }> | null = null;
  let failedIn: number | null = null;
  const start = (): Tracked<{ default: T }> => {
    if (failedIn !== null && failedIn !== round) {
      pending = null;
      failedIn = null;
    }
    if (pending) return pending;
    const tracked: Tracked<{ default: T }> = importWithRetry(load).then(
      (module) => {
        tracked.status = 'fulfilled';
        tracked.value = module;
        return module;
      },
      (error: unknown) => {
        failedIn = round;
        tracked.status = 'rejected';
        tracked.reason = error;
        throw error;
      },
    );
    tracked.status = 'pending';
    pending = tracked;
    return tracked;
  };
  function Lazy(props: ComponentProps<T>): React.ReactElement {
    const Loaded = use(start() as Promise<{ default: T }>).default as ComponentType<ComponentProps<T>>;
    return <Loaded {...props} />;
  }
  return Lazy as unknown as T;
}
