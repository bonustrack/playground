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

export function lazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>): T {
  let pending: Promise<{ default: T }> | null = null;
  let failedIn: number | null = null;
  let loaded: T | null = null;
  const start = (): Promise<{ default: T }> => {
    if (failedIn !== null && failedIn !== round) {
      pending = null;
      failedIn = null;
    }
    pending ??= importWithRetry(load).then(
      (module) => {
        loaded = module.default;
        return module;
      },
      (error: unknown) => {
        failedIn = round;
        throw error;
      },
    );
    return pending;
  };
  function Lazy(props: ComponentProps<T>): React.ReactElement {
    const Loaded = (loaded ?? use(start()).default) as ComponentType<ComponentProps<T>>;
    return <Loaded {...props} />;
  }
  return Lazy as unknown as T;
}
