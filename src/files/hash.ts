import { CHUNK_BYTES } from './model';

export const DIGEST_BYTES = 32;

export async function digest(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

export function chunkCount(size: number): number {
  return Math.ceil(size / CHUNK_BYTES);
}

export function chunkLength(size: number, index: number): number {
  return Math.min(CHUNK_BYTES, size - index * CHUNK_BYTES);
}

export function sameDigest(a: Uint8Array, manifest: Uint8Array, index: number): boolean {
  const offset = index * DIGEST_BYTES;
  for (let i = 0; i < DIGEST_BYTES; i += 1) if (a[i] !== manifest[offset + i]) return false;
  return true;
}

export async function hashBlob(
  blob: Blob,
  onProgress?: (fraction: number) => void,
): Promise<{ hash: string; manifest: Uint8Array<ArrayBuffer> }> {
  const count = chunkCount(blob.size);
  const manifest = new Uint8Array(count * DIGEST_BYTES);
  for (let index = 0; index < count; index += 1) {
    const start = index * CHUNK_BYTES;
    const part = await blob.slice(start, start + CHUNK_BYTES).arrayBuffer();
    manifest.set(await digest(part), index * DIGEST_BYTES);
    onProgress?.((index + 1) / count);
  }
  return { hash: toHex(await digest(manifest)), manifest };
}
