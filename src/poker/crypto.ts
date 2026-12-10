export const DECK_SIZE = 52;

const MODULUS = BigInt(
  '0xFFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA237327FFFFFFFFFFFFFFFF',
);
const ORDER = (MODULUS - 1n) / 2n;
const KEY_BYTES = 32;
const MAX_VALUE_HEX = 512;
const MAX_KEY_HEX = 64;
const HEX = /^[0-9a-f]+$/;
const WINDOW_BITS = 5;

const CARD_PRIMES = [
  2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 101, 103, 107, 109, 113, 127, 131, 137,
  139, 149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199, 211, 223, 227, 229, 233, 239,
];
const CARD_VALUES = CARD_PRIMES.map((prime) => BigInt(prime * prime));
const CARD_BY_VALUE = new Map(CARD_VALUES.map((value, index) => [value, index]));

export const PLAIN_DECK: readonly string[] = CARD_VALUES.map((value) => value.toString(16));

export function isDeckValue(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_VALUE_HEX || !HEX.test(value)) return false;
  const parsed = BigInt(`0x${value}`);
  return parsed > 1n && parsed < MODULUS - 1n;
}

export function isDeckKey(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_KEY_HEX || !HEX.test(value)) return false;
  return BigInt(`0x${value}`) > 1n;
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

function shuffled<T>(items: readonly T[], keep = items.length): T[] {
  const copy = [...items];
  for (let i = 0; i < keep; i++) {
    const pick = i + randomBelow(copy.length - i);
    [copy[i], copy[pick]] = [copy[pick] as T, copy[i] as T];
  }
  return copy.slice(0, keep);
}

const toBig = (hex: string): bigint => BigInt(`0x${hex}`);

export function createKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  bytes[0] = (bytes[0] ?? 0) | 0x80;
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function lockAndShuffle(values: readonly string[], key: string): string[] {
  const exponent = toBig(key);
  return shuffled(values.map((value) => power(toBig(value), exponent).toString(16)));
}

export function pickAndLock(values: readonly string[], keys: readonly string[]): string[] {
  return shuffled(values, keys.length).map((value, index) => power(toBig(value), toBig(keys[index] ?? '1')).toString(16));
}

export function rekey(values: readonly string[], shuffleKey: string, keys: readonly string[]): string[] {
  const undo = inverse(toBig(shuffleKey));
  return values.map((value, index) => power(toBig(value), (undo * toBig(keys[index] ?? '1')) % ORDER).toString(16));
}

export function openCard(value: string, keys: readonly string[]): number | null {
  let exponent = 1n;
  for (const key of keys) exponent = (exponent * inverse(toBig(key))) % ORDER;
  return CARD_BY_VALUE.get(power(toBig(value), exponent)) ?? null;
}
