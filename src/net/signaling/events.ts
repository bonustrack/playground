import { schnorr } from '@noble/secp256k1';
import { genId } from '@trystero-p2p/core';

export interface SignedEvent {
  id: string;
  text: string;
}

const MAX_CACHED_EVENTS = 64;
const encoder = new TextEncoder();

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export function topicKind(topic: string): number {
  let hash = 2166136261;
  for (let i = 0; i < topic.length; i++) hash = Math.imul(hash ^ topic.charCodeAt(i), 16777619);
  return ((hash >>> 0) % 10000) + 20000;
}

export class EventSigner {
  readonly pubkey: string;
  private readonly secretKey: Uint8Array;
  private readonly cache = new Map<string, Promise<SignedEvent>>();

  constructor() {
    const { secretKey, publicKey } = schnorr.keygen();
    this.secretKey = secretKey;
    this.pubkey = toHex(publicKey);
  }

  announce(topic: string, payload: string, createdAt: number): Promise<SignedEvent> {
    let content = payload;
    try {
      const parsed: unknown = JSON.parse(payload);
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) content = JSON.stringify({ ...parsed, nonce: genId(8) });
    } catch {
      content = payload;
    }
    return this.build(topic, content, createdAt);
  }

  sign(topic: string, content: string, createdAt: number): Promise<SignedEvent> {
    const key = `${topic}\n${createdAt}\n${content}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const pending = this.build(topic, content, createdAt);
    this.cache.set(key, pending);
    if (this.cache.size > MAX_CACHED_EVENTS) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    pending.catch(() => this.cache.delete(key));
    return pending;
  }

  private async build(topic: string, content: string, createdAt: number): Promise<SignedEvent> {
    const kind = topicKind(topic);
    const tags = [['x', topic]];
    const serialized = JSON.stringify([0, this.pubkey, createdAt, kind, tags, content]);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(serialized)));
    const sig = await schnorr.signAsync(digest, this.secretKey);
    const id = toHex(digest);
    const event = { kind, tags, created_at: createdAt, content, pubkey: this.pubkey, id, sig: toHex(sig) };
    return { id, text: JSON.stringify(['EVENT', event]) };
  }
}
