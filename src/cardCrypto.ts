export const CARD_COUNT = 52;
const SUIT_SIZE = 13;
const MAX_VALUE_HEX_LENGTH = 384;
const HEX_VALUE = /^[0-9a-f]+$/;
const YIELD_EVERY = 4;
const RANDOM_BYTES = 200;

const MODULUS = BigInt(
  '0xFFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA237327FFFFFFFFFFFFFFFF',
);
const ORDER = (MODULUS - 1n) / 2n;
const GENERATOR = 4n;

const CARD_PRIMES = [
  2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 101, 103, 107, 109, 113, 127, 131, 137,
  139, 149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199, 211, 223, 227, 229, 233, 239,
];
const CARD_VALUES = CARD_PRIMES.map((prime) => BigInt(prime * prime));
const CARD_BY_VALUE = new Map(CARD_VALUES.map((value, index) => [value, index]));

export const PLAIN_DECK: readonly string[] = CARD_VALUES.map((value) => value.toString(16));
export const CARD_SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export const CARD_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;

export interface LockerKey {
  lock: bigint;
  unlock: bigint;
  commit: string;
}

export interface UnlockProof {
  c: string;
  r: string;
}

export function cardSuit(card: number): (typeof CARD_SUITS)[number] {
  return CARD_SUITS[Math.floor(card / SUIT_SIZE)] ?? 'spades';
}

export function cardRank(card: number): string {
  return CARD_RANKS[card % SUIT_SIZE] ?? 'A';
}

export function isGroupValueHex(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_VALUE_HEX_LENGTH || !HEX_VALUE.test(value)) return false;
  const parsed = BigInt(`0x${value}`);
  return parsed > 1n && parsed < MODULUS - 1n;
}

function power(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let factor = base % modulus;
  let remaining = exponent;
  while (remaining > 0n) {
    if (remaining & 1n) result = (result * factor) % modulus;
    remaining >>= 1n;
    if (remaining > 0n) factor = (factor * factor) % modulus;
  }
  return result;
}

function randomScalar(): bigint {
  const bytes = crypto.getRandomValues(new Uint8Array(RANDOM_BYTES));
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return (value % (ORDER - 2n)) + 2n;
}

function randomIndexBelow(limit: number): number {
  const range = 2 ** 32;
  const ceiling = range - (range % limit);
  const draw = new Uint32Array(1);
  do crypto.getRandomValues(draw);
  while ((draw[0] ?? 0) >= ceiling);
  return (draw[0] ?? 0) % limit;
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

async function challenge(parts: readonly string[]): Promise<bigint> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('|')));
  return BigInt(`0x${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`);
}

export function createLockerKey(): LockerKey {
  const lock = randomScalar();
  const unlock = power(lock, ORDER - 2n, ORDER);
  return { lock, unlock, commit: power(GENERATOR, unlock, MODULUS).toString(16) };
}

export async function lockAndShuffle(values: readonly string[], key: LockerKey): Promise<string[]> {
  const locked: string[] = [];
  for (const [index, value] of values.entries()) {
    locked.push(power(BigInt(`0x${value}`), key.lock, MODULUS).toString(16));
    if (index % YIELD_EVERY === YIELD_EVERY - 1) await yieldToBrowser();
  }
  for (let last = locked.length - 1; last > 0; last--) {
    const pick = randomIndexBelow(last + 1);
    [locked[last], locked[pick]] = [locked[pick] ?? '', locked[last] ?? ''];
  }
  return locked;
}

export function unlock(value: string, key: LockerKey): string {
  return power(BigInt(`0x${value}`), key.unlock, MODULUS).toString(16);
}

export async function proveUnlock(input: string, output: string, key: LockerKey): Promise<UnlockProof> {
  const nonce = randomScalar();
  const first = power(GENERATOR, nonce, MODULUS).toString(16);
  const second = power(BigInt(`0x${input}`), nonce, MODULUS).toString(16);
  const c = await challenge([key.commit, input, output, first, second]);
  return { c: c.toString(16), r: ((nonce + c * key.unlock) % ORDER).toString(16) };
}

export async function verifyUnlock(input: string, output: string, commit: string, proof: UnlockProof): Promise<boolean> {
  const c = BigInt(`0x${proof.c}`);
  const r = BigInt(`0x${proof.r}`);
  if (c >= ORDER || r >= ORDER) return false;
  const undo = ORDER - c;
  const first = (power(GENERATOR, r, MODULUS) * power(BigInt(`0x${commit}`), undo, MODULUS)) % MODULUS;
  await yieldToBrowser();
  const second = (power(BigInt(`0x${input}`), r, MODULUS) * power(BigInt(`0x${output}`), undo, MODULUS)) % MODULUS;
  return (await challenge([commit, input, output, first.toString(16), second.toString(16)])) === c;
}

export function cardFromValue(value: string): number | null {
  return CARD_BY_VALUE.get(BigInt(`0x${value}`)) ?? null;
}
