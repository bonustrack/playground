const MODULUS = BigInt(
  '0xFFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE649286651ECE65381FFFFFFFFFFFFFFFF',
);
const ORDER = (MODULUS - 1n) / 2n;
const KEY_BYTES = 32;
const TOKEN_BYTES = 32;
const WINDOW_BITS = 5;
const HEX = /^[0-9a-f]{1,260}$/;
const KEY = /^[0-9a-f]{64}$/;

export const MARKER = '4';

export function isLockValue(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value) && value !== '0' && value !== '1';
}

export function isLockKey(value: unknown): value is string {
  return typeof value === 'string' && KEY.test(value);
}

function power(base: bigint, exponent: bigint): bigint {
  const odd: bigint[] = [base % MODULUS];
  const square = ((odd[0] ?? 1n) * (odd[0] ?? 1n)) % MODULUS;
  for (let i = 1; i < 1 << (WINDOW_BITS - 1); i++) odd.push(((odd[i - 1] ?? 1n) * square) % MODULUS);
  const bits = exponent.toString(2);
  let result = 1n;
  let i = 0;
  while (i < bits.length) {
    if (bits[i] === '0') {
      result = (result * result) % MODULUS;
      i += 1;
      continue;
    }
    let end = Math.min(i + WINDOW_BITS, bits.length);
    while (bits[end - 1] === '0') end -= 1;
    for (let k = i; k < end; k++) result = (result * result) % MODULUS;
    result = (result * (odd[(parseInt(bits.slice(i, end), 2) - 1) >> 1] ?? 1n)) % MODULUS;
    i = end;
  }
  return result;
}

function inverse(value: bigint): bigint {
  let [oldR, r] = [value % ORDER, ORDER];
  let [oldS, s] = [1n, 0n];
  while (r !== 0n) {
    const quotient = oldR / r;
    [oldR, r] = [r, oldR - quotient * r];
    [oldS, s] = [s, oldS - quotient * s];
  }
  return ((oldS % ORDER) + ORDER) % ORDER;
}

function randomBelow(limit: number): number {
  const range = 2 ** 32;
  const ceiling = range - (range % limit);
  const draw = new Uint32Array(1);
  do crypto.getRandomValues(draw);
  while ((draw[0] ?? 0) >= ceiling);
  return (draw[0] ?? 0) % limit;
}

export function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const pick = randomBelow(i + 1);
    [copy[i], copy[pick]] = [copy[pick] as T, copy[i] as T];
  }
  return copy;
}

const toBig = (hex: string): bigint => BigInt(`0x${hex}`);
const hexOf = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export function createKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  bytes[0] = (bytes[0] ?? 0) | 0x80;
  return hexOf(bytes);
}

export function createToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(TOKEN_BYTES));
  bytes[0] = (bytes[0] ?? 0) | 0x80;
  const root = toBig(hexOf(bytes));
  return ((root * root) % MODULUS).toString(16);
}

export function lockAndShuffle(values: readonly string[], key: string): string[] {
  const exponent = toBig(key);
  return shuffle(values.map((value) => power(toBig(value), exponent).toString(16)));
}

export function pickAndLock(values: readonly string[], keys: readonly string[]): string[] {
  return shuffle(values).map((value, index) => power(toBig(value), toBig(keys[index] ?? '1')).toString(16));
}

export function rekey(values: readonly string[], shuffleKey: string, keys: readonly string[]): string[] {
  const undo = inverse(toBig(shuffleKey));
  return values.map((value, index) => power(toBig(value), (undo * toBig(keys[index] ?? '1')) % ORDER).toString(16));
}

export function unlock(value: string, keys: readonly string[]): string {
  let exponent = 1n;
  for (const key of keys) exponent = (exponent * inverse(toBig(key))) % ORDER;
  return power(toBig(value), exponent).toString(16);
}
