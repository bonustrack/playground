import { callCache } from '../../history';
import { clockNow } from './clock';

const ROOM_SALT = 'playground/room/v4';
const ROOM_ITERATIONS = 310_000;
const DAY_MS = 86_400_000;
const FRAME_SIZES: readonly number[] = [4096, 16384, 65536];
const IV_BYTES = 12;
const OVERHEAD = IV_BYTES + 16;
const FRESH_MS = 10 * 60_000;
const MAX_SEEN = 8192;
const MAX_ROOMS = 16;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const rooms = callCache(new Map<string, Promise<RoomKeys>>());

export const dayOf = (ms: number): number => Math.floor(ms / DAY_MS);

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export interface RoomKeys {
  readonly joinId: string;
  route(day: number): Promise<string>;
  seal(route: string, topic: string, payload: string): Promise<ArrayBuffer | null>;
  open(route: string, frame: ArrayBuffer): Promise<[string, string] | null>;
}

async function deriveKeys(roomId: string): Promise<RoomKeys> {
  const material = await crypto.subtle.importKey('raw', encoder.encode(roomId), 'PBKDF2', false, ['deriveBits']);
  const secret = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(ROOM_SALT), iterations: ROOM_ITERATIONS },
    material,
    256,
  );
  const master = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const hkdf = (label: string): HkdfParams => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: encoder.encode(label) });
  const [join, routeKey, sealKey] = await Promise.all([
    crypto.subtle.deriveBits(hkdf('join'), master, 256),
    crypto.subtle.deriveKey(hkdf('route'), master, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
    crypto.subtle.deriveKey(hkdf('seal'), master, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  ]);
  const seen = new Map<string, number>();
  const firstSight = (iv: Uint8Array, sentAt: number): boolean => {
    const id = toBase64Url(iv);
    if (seen.has(id)) return false;
    const now = clockNow();
    for (const [known, until] of seen) {
      if (until > now && seen.size < MAX_SEEN) break;
      seen.delete(known);
    }
    seen.set(id, sentAt + FRESH_MS);
    return true;
  };
  return {
    joinId: toBase64Url(new Uint8Array(join)),
    route: async (day) => toBase64Url(new Uint8Array(await crypto.subtle.sign('HMAC', routeKey, encoder.encode(`route ${day}`)))),
    seal: async (route, topic, payload) => {
      const text = encoder.encode(JSON.stringify([clockNow(), topic, payload]));
      const size = FRAME_SIZES.find((candidate) => text.length + OVERHEAD <= candidate);
      if (size === undefined) return null;
      const padded = new Uint8Array(size - OVERHEAD);
      padded.set(text);
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(route) }, sealKey, padded);
      const frame = new Uint8Array(size);
      frame.set(iv);
      frame.set(new Uint8Array(sealed), IV_BYTES);
      return frame.buffer;
    },
    open: async (route, frame) => {
      if (!FRAME_SIZES.includes(frame.byteLength)) return null;
      const iv = new Uint8Array(frame, 0, IV_BYTES);
      try {
        const params = { name: 'AES-GCM', iv, additionalData: encoder.encode(route) };
        const text = decoder.decode(await crypto.subtle.decrypt(params, sealKey, new Uint8Array(frame, IV_BYTES)));
        const end = text.indexOf('\0');
        const message: unknown = JSON.parse(end === -1 ? text : text.slice(0, end));
        if (!Array.isArray(message) || message.length !== 3) return null;
        const [sentAt, topic, payload] = message as unknown[];
        if (typeof sentAt !== 'number' || !Number.isFinite(sentAt) || typeof topic !== 'string' || typeof payload !== 'string') return null;
        if (Math.abs(sentAt - clockNow()) > FRESH_MS || !firstSight(iv, sentAt)) return null;
        return [topic, payload];
      } catch {
        return null;
      }
    },
  };
}

export function roomKeys(roomId: string): Promise<RoomKeys> {
  const known = rooms.get(roomId);
  if (known) return known;
  const pending = deriveKeys(roomId);
  rooms.set(roomId, pending);
  pending.catch(() => {
    if (rooms.get(roomId) === pending) rooms.delete(roomId);
  });
  if (rooms.size > MAX_ROOMS) {
    const oldest = rooms.keys().next().value;
    if (oldest !== undefined) rooms.delete(oldest);
  }
  return pending;
}
