import { createKey, isDeckKey } from './crypto';

export interface HandSecrets {
  h: string;
  shuffle: string;
  positions: string[];
}

const PID_PREFIX = 'poker.pid.';
const SECRET_PREFIX = 'poker.secret.';
const ID = /^[\w-]{6,64}$/;

function read(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(storage: Storage | undefined, key: string, value: string | null): void {
  try {
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, value);
  } catch {
    return;
  }
}

const session = (): Storage | undefined => (typeof sessionStorage === 'undefined' ? undefined : sessionStorage);
const local = (): Storage | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage);

export function playerId(roomId: string): string {
  const saved = read(session(), PID_PREFIX + roomId);
  if (saved && ID.test(saved)) return saved;
  const fresh = `p${crypto.randomUUID().replaceAll('-', '').slice(0, 15)}`;
  write(session(), PID_PREFIX + roomId, fresh);
  return fresh;
}

export function adoptPlayerId(roomId: string, pid: string): void {
  write(session(), PID_PREFIX + roomId, pid);
}

export function savedSecrets(roomId: string, pid: string, h: string, positions: number): HandSecrets | null {
  const storageKey = `${SECRET_PREFIX}${roomId}.${pid}`;
  const raw = read(local(), storageKey);
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as Partial<HandSecrets>;
    if (
      saved.h === h &&
      isDeckKey(saved.shuffle) &&
      Array.isArray(saved.positions) &&
      saved.positions.length === positions &&
      saved.positions.every(isDeckKey)
    ) {
      return { h, shuffle: saved.shuffle, positions: saved.positions };
    }
  } catch {
    write(local(), storageKey, null);
  }
  return null;
}

export function keepSecrets(roomId: string, pid: string, secrets: HandSecrets): void {
  write(local(), `${SECRET_PREFIX}${roomId}.${pid}`, JSON.stringify(secrets));
}

export function handSecrets(roomId: string, pid: string, h: string, positions: number): HandSecrets {
  const saved = savedSecrets(roomId, pid, h, positions);
  if (saved) return saved;
  const secrets: HandSecrets = { h, shuffle: createKey(), positions: Array.from({ length: positions }, () => createKey()) };
  keepSecrets(roomId, pid, secrets);
  return secrets;
}
