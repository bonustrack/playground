import { sha256 } from '../misterwhite/rules';
import { callCache } from '../history';
import { createKey, isLockKey } from './lock';

const PID_PREFIX = 'piste.pid.';
const KNOWN_PREFIX = 'piste.pids.';
const STORE_PREFIX = 'piste.s.';
const ID = /^p[0-9a-f]{15}$/;
const BOX_BYTES = 128;
const MAX_KNOWN = 6;
const KEEP_ROUNDS = 4;

export interface Box {
  iv: string;
  ct: string;
}

export interface EpochKeys {
  s: string;
  k: string[];
}

export interface RoundKeys {
  s: string;
  k: string[];
  t?: string[];
  w?: string;
  n?: string;
  v?: string;
}

interface Store {
  g: string;
  e: Record<string, EpochKeys>;
  r: Record<string, RoundKeys>;
}

function read(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: string | null): void {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
  } catch {
    return;
  }
}

const session = (): Storage => sessionStorage;

export function knownPids(roomId: string): string[] {
  try {
    const parsed = JSON.parse(read(session, KNOWN_PREFIX + roomId) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((pid): pid is string => typeof pid === 'string' && ID.test(pid)) : [];
  } catch {
    return [];
  }
}

function remember(roomId: string, pid: string): void {
  const known = [pid, ...knownPids(roomId).filter((other) => other !== pid)].slice(0, MAX_KNOWN);
  write(session, KNOWN_PREFIX + roomId, JSON.stringify(known));
}

export function playerId(roomId: string, sessionId?: string): string {
  const saved = read(session, PID_PREFIX + roomId);
  if (sessionId) {
    const bound = 'p' + sessionId.slice(0, 15);
    if (saved !== bound) adoptPlayerId(roomId, bound);
    return bound;
  }
  if (saved && ID.test(saved)) return saved;
  const fresh = `p${crypto.randomUUID().replaceAll('-', '').slice(0, 15)}`;
  write(session, PID_PREFIX + roomId, fresh);
  remember(roomId, fresh);
  return fresh;
}

export function adoptPlayerId(roomId: string, pid: string): void {
  write(session, PID_PREFIX + roomId, pid);
  remember(roomId, pid);
}

const cache = callCache(new Map<string, Store>());

function validKeys(value: unknown, size: number): value is EpochKeys {
  if (typeof value !== 'object' || value === null) return false;
  const keys = value as Partial<EpochKeys>;
  return isLockKey(keys.s) && Array.isArray(keys.k) && keys.k.length === size && keys.k.every(isLockKey);
}

function storeFor(roomId: string, pid: string, gameId: string): Store {
  const storageKey = `${STORE_PREFIX}${roomId}.${pid}`;
  const cached = cache.get(storageKey);
  if (cached?.g === gameId) return cached;
  let store: Store = { g: gameId, e: {}, r: {} };
  try {
    const parsed = JSON.parse(read(session, storageKey) ?? 'null') as Partial<Store> | null;
    if (parsed?.g === gameId && typeof parsed.e === 'object' && typeof parsed.r === 'object' && parsed.e && parsed.r) {
      store = { g: gameId, e: parsed.e, r: parsed.r };
    }
  } catch {
    store = { g: gameId, e: {}, r: {} };
  }
  cache.set(storageKey, store);
  return store;
}

function save(roomId: string, pid: string, store: Store): void {
  write(session, `${STORE_PREFIX}${roomId}.${pid}`, JSON.stringify(store));
}

export function hasSecrets(roomId: string, pid: string, gameId: string): boolean {
  const store = storeFor(roomId, pid, gameId);
  return Object.keys(store.e).length > 0;
}

export function epochKeys(roomId: string, pid: string, gameId: string, epochId: string, size: number, live: readonly string[]): EpochKeys {
  const store = storeFor(roomId, pid, gameId);
  const saved = store.e[epochId];
  if (validKeys(saved, size)) return saved;
  const fresh: EpochKeys = { s: createKey(), k: Array.from({ length: size }, () => createKey()) };
  const kept: Record<string, EpochKeys> = {};
  for (const id of live) {
    const keys = store.e[id];
    if (keys) kept[id] = keys;
  }
  store.e = { ...kept, [epochId]: fresh };
  save(roomId, pid, store);
  return fresh;
}

export function roundKeys(roomId: string, pid: string, gameId: string, rid: string, size: number): RoundKeys {
  const store = storeFor(roomId, pid, gameId);
  const saved = store.r[rid];
  if (saved && validKeys(saved, size)) return saved;
  const fresh: RoundKeys = { s: createKey(), k: Array.from({ length: size }, () => createKey()) };
  const recent = Object.keys(store.r).slice(-(KEEP_ROUNDS - 1));
  const kept: Record<string, RoundKeys> = {};
  for (const id of recent) {
    const keys = store.r[id];
    if (keys) kept[id] = keys;
  }
  store.r = { ...kept, [rid]: fresh };
  save(roomId, pid, store);
  return fresh;
}

export function patchRound(roomId: string, pid: string, gameId: string, rid: string, patch: Partial<RoundKeys>): RoundKeys | null {
  const store = storeFor(roomId, pid, gameId);
  const saved = store.r[rid];
  if (!saved) return null;
  const next = { ...saved, ...patch };
  store.r = { ...store.r, [rid]: next };
  save(roomId, pid, store);
  return next;
}

export function peekRound(roomId: string, pid: string, gameId: string, rid: string): RoundKeys | null {
  return storeFor(roomId, pid, gameId).r[rid] ?? null;
}

export function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function wordCommit(gameId: string, rid: string, word: string, nonce: string): string {
  return sha256(`piste|${gameId}|${rid}|${word}|${nonce}`);
}

export function leftProof(gameId: string, rid: string, seat: number, word: string, nonce: string): string {
  return sha256(`l|${gameId}|${rid}|${seat}|${word}|${nonce}`);
}

export function voteHash(gameId: string, rid: string, seat: number, target: number, nonce: string): string {
  return sha256(`v|${gameId}|${rid}|${seat}|${target}|${nonce}`);
}

function utf8(value: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(value);
  const bytes = new Uint8Array(new ArrayBuffer(encoded.length));
  bytes.set(encoded);
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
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

async function tokenKey(token: string, salt: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', utf8(token), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: utf8(salt), info: utf8('piste-word') },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function pad(text: string): Uint8Array<ArrayBuffer> {
  const bytes = utf8(text);
  const result = new Uint8Array(new ArrayBuffer(Math.max(BOX_BYTES, bytes.length + 1)));
  result.set(bytes);
  result[bytes.length] = 0x80;
  return result;
}

function unpad(bytes: Uint8Array): string | null {
  let end = bytes.length - 1;
  while (end >= 0 && bytes[end] === 0) end--;
  return end >= 0 && bytes[end] === 0x80 ? new TextDecoder().decode(bytes.subarray(0, end)) : null;
}

export async function sealWord(tokens: readonly string[], salt: string, word: string, nonce: string): Promise<Box[]> {
  const plain = JSON.stringify({ w: word, n: nonce });
  return Promise.all(
    tokens.map(async (token) => {
      const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
      const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await tokenKey(token, salt), pad(plain));
      return { iv: toBase64(iv), ct: toBase64(new Uint8Array(sealed)) };
    }),
  );
}

export async function openWord(boxes: readonly Box[], token: string, salt: string): Promise<{ w: string; n: string } | null> {
  const key = await tokenKey(token, salt);
  for (const box of boxes) {
    try {
      const plain = unpad(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(box.iv) }, key, fromBase64(box.ct))));
      const parsed = plain === null ? null : (JSON.parse(plain) as { w?: unknown; n?: unknown });
      if (parsed && typeof parsed.w === 'string' && typeof parsed.n === 'string') return { w: parsed.w, n: parsed.n };
    } catch {
      continue;
    }
  }
  return null;
}
