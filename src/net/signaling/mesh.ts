import { genId } from '@trystero-p2p/core';
import type { TopicHandler, Transport } from './transport';

export interface MeshPacket {
  v: number;
  i: string;
  t: string;
  p: string;
  h: number;
}

export type MeshSend = (packet: MeshPacket, targets: string[]) => void;

const MESH_VERSION = 1;
const MESH_TTL = 2;
const MAX_PAYLOAD_CHARS = 32768;
const SEEN_TTL_MS = 120000;
const SEEN_KEEP = 1024;
const RATE_WINDOW_MS = 10000;
const RATE_LIMIT = 400;
const FORWARD_LIMIT = 120;
const MAX_OWNERS = 512;
const TOPIC_PATTERN = /^[\w-]{1,128}$/;
const ID_PATTERN = /^[0-9A-Za-z]{8,32}$/;

const isMeshPacket = (value: unknown): value is MeshPacket => {
  if (value === null || typeof value !== 'object') return false;
  const packet = value as Record<string, unknown>;
  return (
    packet.v === MESH_VERSION &&
    typeof packet.i === 'string' &&
    ID_PATTERN.test(packet.i) &&
    typeof packet.t === 'string' &&
    TOPIC_PATTERN.test(packet.t) &&
    typeof packet.p === 'string' &&
    packet.p.length <= MAX_PAYLOAD_CHARS &&
    Number.isInteger(packet.h) &&
    (packet.h as number) >= 1 &&
    (packet.h as number) <= MESH_TTL
  );
};

export class MeshTransport implements Transport {
  readonly kind = 'mesh';
  readonly url = 'mesh';
  readonly linked = new Set<string>();
  private readonly peers: ReadonlySet<string>;
  private readonly changed: () => void;
  private readonly topics = new Map<string, Set<TopicHandler>>();
  private readonly own = new Set<string>();
  private readonly announces = new Map<string, string>();
  private readonly seen = new Map<string, number>();
  private readonly rates = new Map<string, { start: number; count: number }>();
  private readonly forwards = new Map<string, { start: number; count: number }>();
  private readonly owners = new Map<string, string>();
  private sender: MeshSend | null = null;

  constructor(peers: ReadonlySet<string>, changed: () => void) {
    this.peers = peers;
    this.changed = changed;
  }

  get attached(): boolean {
    return this.sender !== null;
  }

  link(send: MeshSend): () => void {
    this.sender = send;
    this.introduce([...this.peers]);
    this.replay();
    return () => {
      if (this.sender === send) this.sender = null;
    };
  }

  subscribe(topic: string, handler: TopicHandler, own: boolean): () => void {
    let handlers = this.topics.get(topic);
    if (!handlers) {
      handlers = new Set();
      this.topics.set(topic, handlers);
    }
    handlers.add(handler);
    if (own && !this.own.has(topic)) {
      this.own.add(topic);
      this.introduce([...this.peers]);
    }
    return () => {
      const current = this.topics.get(topic);
      if (!current?.delete(handler) || current.size > 0) return;
      this.topics.delete(topic);
      this.own.delete(topic);
      this.announces.delete(topic);
    };
  }

  publish(topic: string, payload: string, announce: boolean): boolean {
    if (announce) this.announces.set(topic, payload);
    this.emit(topic, payload, [...this.peers]);
    return true;
  }

  replay(topic?: string): void {
    for (const [key, payload] of this.announces) if (topic === undefined || key === topic) this.emit(key, payload, [...this.peers]);
  }

  peerJoined(peerId: string): void {
    this.introduce([peerId]);
    for (const [topic, payload] of this.announces) this.emit(topic, payload, [peerId]);
  }

  peerLeft(peerId: string): void {
    this.rates.delete(peerId);
    this.forwards.delete(peerId);
    for (const [topic, owner] of this.owners) if (owner === peerId) this.owners.delete(topic);
    if (this.linked.delete(peerId)) this.changed();
  }

  receive(data: unknown, from: string): void {
    if (!isMeshPacket(data) || !within(this.rates, from, RATE_LIMIT, 1)) return;
    if (!this.linked.has(from) && this.peers.has(from)) {
      this.linked.add(from);
      this.changed();
    }
    if (data.p === '') {
      if (this.peers.has(from) && (this.owners.size < MAX_OWNERS || this.owners.has(data.t))) this.owners.set(data.t, from);
      return;
    }
    if (this.seen.has(data.i)) return;
    this.remember(data.i);
    this.topics.get(data.t)?.forEach((handler) => handler(data.t, data.p));
    if (data.h <= 1 || this.own.has(data.t)) return;
    const owner = this.owners.get(data.t);
    const targets = this.topics.has(data.t)
      ? [...this.peers].filter((peerId) => peerId !== from)
      : owner && owner !== from && this.peers.has(owner)
        ? [owner]
        : [];
    if (targets.length > 0 && within(this.forwards, from, FORWARD_LIMIT, targets.length))
      this.sender?.({ ...data, h: data.h - 1 }, targets);
  }

  clear(): void {
    this.sender = null;
    this.linked.clear();
    this.rates.clear();
    this.forwards.clear();
    this.owners.clear();
    this.seen.clear();
  }

  private introduce(targets: string[]): void {
    if (!this.sender || targets.length === 0) return;
    for (const topic of this.own) this.sender({ v: MESH_VERSION, i: genId(16), t: topic, p: '', h: 1 }, targets);
  }

  private emit(topic: string, payload: string, targets: string[]): void {
    if (!this.sender || targets.length === 0 || payload.length > MAX_PAYLOAD_CHARS) return;
    const packet: MeshPacket = { v: MESH_VERSION, i: genId(16), t: topic, p: payload, h: MESH_TTL };
    this.remember(packet.i);
    this.sender(packet, targets);
  }

  private remember(id: string): void {
    const now = Date.now();
    this.seen.set(id, now);
    for (const [key, at] of this.seen) {
      if (this.seen.size <= SEEN_KEEP && now - at < SEEN_TTL_MS) break;
      this.seen.delete(key);
    }
  }
}

function within(counters: Map<string, { start: number; count: number }>, from: string, limit: number, cost: number): boolean {
  const now = Date.now();
  const counter = counters.get(from);
  if (!counter || now - counter.start > RATE_WINDOW_MS) {
    counters.set(from, { start: now, count: cost });
    return cost <= limit;
  }
  counter.count += cost;
  return counter.count <= limit;
}
