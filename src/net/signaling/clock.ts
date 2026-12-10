let offsetMs = 0;
const listeners = new Set<() => void>();
const rejectedBy = new Set<string>();
const rejectionListeners = new Set<() => void>();

export const clockNow = (): number => Date.now() + offsetMs;

export const clockSeconds = (): number => Math.floor(clockNow() / 1000);

export const getClockOffset = (): number => offsetMs;

export function setClockOffset(ms: number): void {
  const next = Number.isFinite(ms) ? Math.round(ms) : 0;
  if (next === offsetMs) return;
  offsetMs = next;
  rejectedBy.clear();
  listeners.forEach((listener) => listener());
}

export function noteClockRejection(relayUrl: string): void {
  if (rejectedBy.has(relayUrl)) return;
  rejectedBy.add(relayUrl);
  rejectionListeners.forEach((listener) => listener());
}

export const clockRejections = (): number => rejectedBy.size;

export function onClockRejection(listener: () => void): () => void {
  rejectionListeners.add(listener);
  return () => {
    rejectionListeners.delete(listener);
  };
}

export function onClockOffsetChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface ClockMeasureOptions {
  url?: string;
  timeoutMs?: number;
  apply?: boolean;
}

export async function measureClockOffset(options: ClockMeasureOptions = {}): Promise<number | null> {
  const { timeoutMs = 3000, apply = true } = options;
  if (typeof fetch !== 'function' || typeof location === 'undefined') return null;
  const target = new URL(options.url ?? location.href, location.href);
  target.hash = '';
  target.searchParams.set('clock', Date.now().toString(36));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const sentAt = Date.now();
    const startedAt = performance.now();
    const response = await fetch(target, { method: 'HEAD', cache: 'no-store', signal: controller.signal });
    const halfTrip = (performance.now() - startedAt) / 2;
    const serverMs = Date.parse(response.headers.get('date') ?? '');
    if (!Number.isFinite(serverMs)) return null;
    const offset = Math.round(serverMs + 500 - (sentAt + halfTrip));
    if (apply) setClockOffset(offset);
    return offset;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
