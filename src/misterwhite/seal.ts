import type { Box } from './rules';

const SESSION_PREFIX = 'pg-misterwhite-key:';
const RING_PREFIX = 'pg-misterwhite-ring:';
const RING_SIZE = 6;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;
const PAD_BLOCK = 256;
export const SEAT_BYTES = 256;

export interface KeyPair {
  pub: string;
  priv: CryptoKey;
}

export interface KeyRing {
  own: KeyPair;
  ring: KeyPair[];
}

interface Stored {
  jwk: JsonWebKey;
  at: number;
}

function toBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function utf8(value: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(value);
  const bytes = new Uint8Array(new ArrayBuffer(encoded.length));
  bytes.set(encoded);
  return bytes;
}

function padded(value: string, size: number): Uint8Array<ArrayBuffer> {
  const bytes = utf8(value);
  const total = Math.max(size, Math.ceil((bytes.length + 1) / PAD_BLOCK) * PAD_BLOCK);
  const result = new Uint8Array(new ArrayBuffer(total));
  result.set(bytes);
  result[bytes.length] = 0x80;
  return result;
}

function unpadded(bytes: Uint8Array): Uint8Array | null {
  let end = bytes.length - 1;
  while (end >= 0 && bytes[end] === 0) end--;
  return end >= 0 && bytes[end] === 0x80 ? bytes.subarray(0, end) : null;
}

export function ledgerBytes(seats: number): number {
  return seats * SEAT_BYTES + 512;
}

export function cryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && typeof crypto.subtle !== 'undefined';
}

async function importPair(jwk: JsonWebKey): Promise<KeyPair> {
  const priv = await crypto.subtle.importKey('jwk', jwk, CURVE, true, ['deriveBits']);
  const pub = await crypto.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, ext: true }, CURVE, true, []);
  return { pub: toBase64(await crypto.subtle.exportKey('raw', pub)), priv };
}

function readStorage(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(storage: () => Storage, key: string, value: string): void {
  try {
    storage().setItem(key, value);
  } catch {
    return;
  }
}

function readRing(key: string): Stored[] {
  try {
    const parsed = JSON.parse(readStorage(() => sessionStorage, key) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Stored => typeof item === 'object' && item !== null && 'jwk' in item && typeof (item as Stored).at === 'number',
    );
  } catch {
    return [];
  }
}

async function safeImport(jwk: JsonWebKey): Promise<KeyPair | null> {
  try {
    return await importPair(jwk);
  } catch {
    return null;
  }
}

export async function loadKeyRing(roomId: string): Promise<KeyRing> {
  const sessionKey = `${SESSION_PREFIX}${roomId}`;
  const ringKey = `${RING_PREFIX}${roomId}`;
  let ownJwk: JsonWebKey | null = null;
  try {
    const saved = readStorage(() => sessionStorage, sessionKey);
    ownJwk = saved ? (JSON.parse(saved) as JsonWebKey) : null;
  } catch {
    ownJwk = null;
  }
  let own = ownJwk ? await safeImport(ownJwk) : null;
  if (!own || !ownJwk) {
    const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
    ownJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    own = { pub: toBase64(await crypto.subtle.exportKey('raw', pair.publicKey)), priv: pair.privateKey };
    writeStorage(() => sessionStorage, sessionKey, JSON.stringify(ownJwk));
  }
  const stored = readRing(ringKey);
  const ownD = ownJwk.d;
  const kept = [{ jwk: ownJwk, at: Date.now() }, ...stored.filter((item) => item.jwk.d !== ownD)].slice(0, RING_SIZE);
  writeStorage(() => sessionStorage, ringKey, JSON.stringify(kept));
  const others = await Promise.all(kept.slice(1).map((item) => safeImport(item.jwk)));
  return { own, ring: [own, ...others.filter((pair) => pair !== null)] };
}

export async function adoptKey(roomId: string, pair: KeyPair): Promise<void> {
  const jwk = await crypto.subtle.exportKey('jwk', pair.priv);
  writeStorage(() => sessionStorage, `${SESSION_PREFIX}${roomId}`, JSON.stringify(jwk));
  const ringKey = `${RING_PREFIX}${roomId}`;
  const kept = [{ jwk, at: Date.now() }, ...readRing(ringKey).filter((item) => item.jwk.d !== jwk.d)].slice(0, RING_SIZE);
  writeStorage(() => sessionStorage, ringKey, JSON.stringify(kept));
}

export async function ephemeralKeyPair(): Promise<KeyPair> {
  const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  return { pub: toBase64(await crypto.subtle.exportKey('raw', pair.publicKey)), priv: pair.privateKey };
}

async function sharedKey(priv: CryptoKey, otherPub: string, salt: string, info: string): Promise<CryptoKey> {
  const pub = await crypto.subtle.importKey('raw', fromBase64(otherPub), CURVE, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const material = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: utf8(salt), info: utf8(info) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function sealText(
  priv: CryptoKey,
  recipientPub: string,
  salt: string,
  info: string,
  plain: string,
  size: number,
): Promise<Box> {
  const key = await sharedKey(priv, recipientPub, salt, info);
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, padded(plain, size));
  return { iv: toBase64(iv), ct: toBase64(sealed) };
}

export async function openText(priv: CryptoKey, senderPub: string, salt: string, info: string, box: Box): Promise<string | null> {
  try {
    const key = await sharedKey(priv, senderPub, salt, info);
    const plain = unpadded(
      new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(box.iv) }, key, fromBase64(box.ct))),
    );
    return plain ? new TextDecoder().decode(plain) : null;
  } catch {
    return null;
  }
}

export async function privateNonce(priv: CryptoKey, pub: string, label: string): Promise<string> {
  const other = await crypto.subtle.importKey('raw', fromBase64(pub), CURVE, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: other }, priv, 256);
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array([...new Uint8Array(bits), ...utf8(label)]));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}
