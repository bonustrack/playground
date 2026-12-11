const OLD_KEYS =
  /^(playground\.(files\.(rooms|owner)|city\.progress|(chess|backgammon|fourrow)\.(seats|backup|turn|secrets))$|(poker|president|coinche)\.(secret|id)\.|piste\.(pids|s)\.|pg-misterwhite-ring:)/;
const OLD_FILES_DB = 'playground-files';
const FILES_DB_PREFIX = 'playground-call-files-';
const FILES_DB_KEY = 'playground.files.db';
const SWEEP_AFTER_MS = 5000;

const caches = new Set<{ clear: () => void }>();
const held = new Map<string, Promise<(() => void) | null>>();

export function callCache<T extends { clear: () => void }>(cache: T): T {
  caches.add(cache);
  return cache;
}

function session(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

const canHoldFiles = (): boolean =>
  typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function' && Boolean(navigator.locks);

function hold(name: string): Promise<(() => void) | null> {
  let claim = held.get(name);
  if (!claim) {
    claim = new Promise((resolve) => {
      navigator.locks
        .request(name, { ifAvailable: true }, (lock) => (lock ? new Promise<void>((release) => resolve(release)) : resolve(null)))
        .catch(() => resolve(null));
    });
    held.set(name, claim);
  }
  return claim;
}

async function claimed(name: string): Promise<boolean> {
  const claim = hold(name);
  return Boolean(await claim) && held.get(name) === claim;
}

function deleteDb(name: string): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = request.onerror = () => resolve();
  });
}

export async function filesDb(): Promise<string | null> {
  if (!canHoldFiles()) return null;
  const saved = session()?.getItem(FILES_DB_KEY);
  if (saved?.startsWith(FILES_DB_PREFIX) && (await claimed(saved))) return saved;
  const name = `${FILES_DB_PREFIX}${crypto.randomUUID()}`;
  if (!(await claimed(name))) return null;
  session()?.setItem(FILES_DB_KEY, name);
  return name;
}

export const hasFilesDb = (): boolean => Boolean(session()?.getItem(FILES_DB_KEY));

export function forgetCall(): void {
  for (const cache of caches) cache.clear();
  for (const [name, claim] of held) {
    held.delete(name);
    void claim.then(async (release) => {
      if (!release) return;
      await deleteDb(name);
      release();
    });
  }
  session()?.clear();
}

async function sweepFilesDbs(): Promise<void> {
  const [databases, locks] = await Promise.all([indexedDB.databases(), navigator.locks.query()]);
  const busy = new Set([...(locks.held ?? []), ...(locks.pending ?? [])].map((lock) => lock.name));
  const stale = databases.flatMap(({ name }) => (name?.startsWith(FILES_DB_PREFIX) && !busy.has(name) && !held.has(name) ? [name] : []));
  if (stale.length === 0) return;
  await new Promise((resolve) => setTimeout(resolve, SWEEP_AFTER_MS));
  for (const name of stale) await navigator.locks.request(name, { ifAvailable: true }, (lock) => (lock ? deleteDb(name) : undefined));
}

function forgetOldKeys(): void {
  try {
    for (const key of Object.keys(localStorage)) if (OLD_KEYS.test(key)) localStorage.removeItem(key);
  } catch {
    return;
  }
}

export function forgetOldHistory(): void {
  forgetOldKeys();
  if (typeof indexedDB === 'undefined') return;
  void deleteDb(OLD_FILES_DB);
  if (!canHoldFiles()) return;
  const saved = session()?.getItem(FILES_DB_KEY);
  if (saved?.startsWith(FILES_DB_PREFIX)) void hold(saved);
  void sweepFilesDbs().catch(() => undefined);
}
