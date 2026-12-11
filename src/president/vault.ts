import { createKey, isDeckKey } from '../poker/crypto';
import { cryptoAvailable, openText, sealText } from '../misterwhite/seal';

const ID = /^[\w-]{6,64}$/;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;

export interface RoundSecrets {
  h: string;
  shuffle: string;
  positions: string[];
}

export interface Identity {
  pub: string;
  priv: CryptoKey;
}

function read(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: string): void {
  try {
    storage().setItem(key, value);
  } catch {
    return;
  }
}

const session = (): Storage => sessionStorage;

export const freshId = (): string => `p${crypto.randomUUID().replaceAll('-', '').slice(0, 15)}`;

export function playerId(roomId: string, scope = 'president'): string {
  const saved = read(session, `${scope}.pid.${roomId}`);
  if (saved && ID.test(saved)) return saved;
  const fresh = freshId();
  write(session, `${scope}.pid.${roomId}`, fresh);
  return fresh;
}

export function adoptPlayerId(roomId: string, pid: string, scope = 'president'): void {
  write(session, `${scope}.pid.${roomId}`, pid);
}

export const hasIdentity = (roomId: string, pid: string, scope = 'president'): boolean =>
  Boolean(read(session, `${scope}.id.${roomId}.${pid}`));

export function roundSecrets(roomId: string, pid: string, h: string, positions: number, scope = 'president'): RoundSecrets {
  const storageKey = `${scope}.secret.${roomId}.${pid}`;
  const raw = read(session, storageKey);
  if (raw) {
    try {
      const saved = JSON.parse(raw) as Partial<RoundSecrets>;
      if (saved.h === h && isDeckKey(saved.shuffle) && Array.isArray(saved.positions) && saved.positions.length === positions && saved.positions.every(isDeckKey)) {
        return { h, shuffle: saved.shuffle, positions: saved.positions };
      }
    } catch {
      write(session, storageKey, '');
    }
  }
  const secrets: RoundSecrets = { h, shuffle: createKey(), positions: Array.from({ length: positions }, () => createKey()) };
  write(session, storageKey, JSON.stringify(secrets));
  return secrets;
}

function toBase64(buffer: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function identitySupported(): boolean {
  return cryptoAvailable();
}

export async function loadIdentity(roomId: string, pid: string, scope = 'president'): Promise<Identity> {
  const storageKey = `${scope}.id.${roomId}.${pid}`;
  const saved = read(session, storageKey);
  if (saved) {
    try {
      const jwk = JSON.parse(saved) as JsonWebKey;
      const priv = await crypto.subtle.importKey('jwk', jwk, CURVE, true, ['deriveBits']);
      const pub = await crypto.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, ext: true }, CURVE, true, []);
      return { pub: toBase64(await crypto.subtle.exportKey('raw', pub)), priv };
    } catch {
      write(session, storageKey, '');
    }
  }
  const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  write(session, storageKey, JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)));
  return { pub: toBase64(await crypto.subtle.exportKey('raw', pair.publicKey)), priv: pair.privateKey };
}

export async function sealKeys(
  me: Identity,
  toPub: string,
  h: string,
  from: number,
  to: number,
  keys: Record<number, string>,
  scope = 'president',
): Promise<{ iv: string; ct: string }> {
  return sealText(me.priv, toPub, h, `${scope}:${from}>${to}`, JSON.stringify(keys), 256);
}

export async function openKeys(
  me: Identity,
  fromPub: string,
  h: string,
  from: number,
  to: number,
  box: { iv: string; ct: string },
  scope = 'president',
): Promise<Record<number, string>> {
  const plain = await openText(me.priv, fromPub, h, `${scope}:${from}>${to}`, box);
  if (!plain) return {};
  try {
    const parsed = JSON.parse(plain) as Record<string, unknown>;
    const keys: Record<number, string> = {};
    for (const [position, key] of Object.entries(parsed)) if (isDeckKey(key)) keys[Number(position)] = key;
    return keys;
  } catch {
    return {};
  }
}
