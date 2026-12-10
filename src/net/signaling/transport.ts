import type { EventSigner } from './events';
import { healthChanged, trackRelay, untrackRelay, type RelayKind, type RelayRecord, type RelayState } from './health';

export type TopicHandler = (topic: string, payload: string) => void;

export interface Transport {
  readonly kind: RelayKind | 'mesh';
  readonly url: string;
  subscribe(topic: string, handler: TopicHandler, own: boolean): () => void;
  publish(topic: string, payload: string, announce: boolean, signer: EventSigner): boolean;
  replay(topic?: string): void;
}

interface StoredAnnounce {
  payload: string;
  signer: EventSigner;
}

const CONNECT_TIMEOUT_MS = 10000;
const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 60000;
const WATCH_INTERVAL_MS = 4000;
const STABLE_MS = 30000;
const WAKE_ATTEMPTS = 3;

export const liveSockets = new Set<SocketTransport>();

export abstract class SocketTransport implements Transport {
  readonly kind: RelayKind;
  readonly url: string;
  socket: WebSocket | null = null;
  closed = false;
  retired = false;
  protected readonly topics = new Map<string, Set<TopicHandler>>();
  protected readonly announces = new Map<string, StoredAnnounce>();
  protected readonly record: RelayRecord;
  protected lastRxAt = 0;
  private openedAt = 0;
  private waiters: Array<() => void> = [];
  private attempts = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private watchTimer: ReturnType<typeof setInterval> | null = null;

  constructor(kind: RelayKind, url: string) {
    this.kind = kind;
    this.url = url;
    this.record = trackRelay(url, kind);
    liveSockets.add(this);
  }

  get isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  start(): this {
    this.connect();
    return this;
  }

  whenOpen(): Promise<this> {
    if (this.isOpen) return Promise.resolve(this);
    return new Promise((resolve) => {
      this.waiters.push(() => resolve(this));
    });
  }

  resync(): void {
    if (this.isOpen) this.opened();
  }

  reconnectNow(): void {
    if (this.closed || this.retired || this.socket) return;
    this.attempts = Math.min(this.attempts, WAKE_ATTEMPTS);
    this.connect();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearRetry();
    if (this.socket) this.detach(this.socket);
    this.waiters = [];
    liveSockets.delete(this);
    untrackRelay(this.record);
  }

  subscribe(topic: string, handler: TopicHandler): () => void {
    let handlers = this.topics.get(topic);
    const added = !handlers;
    if (!handlers) {
      handlers = new Set();
      this.topics.set(topic, handlers);
    }
    handlers.add(handler);
    if (added) this.topicsChanged(topic, true);
    return () => {
      const current = this.topics.get(topic);
      if (!current?.delete(handler) || current.size > 0) return;
      this.topics.delete(topic);
      this.announces.delete(topic);
      this.topicsChanged(topic, false);
    };
  }

  publish(topic: string, payload: string, announce: boolean, signer: EventSigner): boolean {
    if (this.closed || this.retired) return false;
    if (announce) this.announces.set(topic, { payload, signer });
    if (this.isOpen) this.transmit(topic, payload, announce, signer);
    return true;
  }

  replay(topic?: string): void {
    if (!this.isOpen) return;
    for (const [key, stored] of this.announces) {
      if (topic === undefined || key === topic) this.transmit(key, stored.payload, true, stored.signer);
    }
  }

  protected deliver(topic: string, payload: string): void {
    this.topics.get(topic)?.forEach((handler) => handler(topic, payload));
  }

  protected confirm(): void {
    if (this.record.subscribed) return;
    this.record.subscribed = true;
    healthChanged();
  }

  protected fail(reason: string): void {
    this.record.lastError = reason.slice(0, 200);
    this.record.lastErrorAt = Date.now();
    healthChanged();
  }

  protected retire(reason: string): void {
    if (this.retired || this.closed) return;
    this.retired = true;
    this.fail(reason);
    this.clearRetry();
    if (this.socket) this.detach(this.socket);
    this.waiters = [];
    this.setState('retired');
  }

  protected restart(reason: string): void {
    if (this.socket) this.drop(this.socket, reason);
  }

  protected dropped?(): void;
  protected watch?(): void;
  protected abstract opened(): void;
  protected abstract received(data: string): void;
  protected abstract topicsChanged(topic: string, added: boolean): void;
  protected abstract transmit(topic: string, payload: string, announce: boolean, signer: EventSigner): void;

  private connect(): void {
    if (this.closed || this.retired || this.socket) return;
    this.clearRetry();
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (error) {
      this.fail(error instanceof Error ? error.message : 'could not connect');
      this.scheduleRetry();
      return;
    }
    this.socket = ws;
    this.setState('connecting');
    const timeout = setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) this.drop(ws, 'connection timed out');
    }, CONNECT_TIMEOUT_MS);
    ws.onopen = () => {
      clearTimeout(timeout);
      if (this.socket !== ws) return;
      this.lastRxAt = Date.now();
      this.openedAt = Date.now();
      this.setState('open');
      if (this.watch) this.watchTimer = setInterval(() => this.watch?.(), WATCH_INTERVAL_MS);
      this.opened();
      this.waiters.splice(0).forEach((wake) => wake());
    };
    ws.onmessage = (event: MessageEvent) => {
      if (this.socket !== ws) return;
      this.lastRxAt = Date.now();
      if (typeof event.data === 'string') this.received(event.data);
    };
    ws.onclose = (event: CloseEvent) => {
      clearTimeout(timeout);
      this.drop(ws, this.record.state === 'open' ? `connection closed (${event.code})` : 'could not connect');
    };
  }

  private drop(ws: WebSocket, reason: string): void {
    if (this.socket !== ws) return;
    if (this.openedAt && Date.now() - this.openedAt >= STABLE_MS) this.attempts = 0;
    this.detach(ws);
    this.fail(reason);
    this.scheduleRetry();
  }

  private detach(ws: WebSocket): void {
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.close();
    this.socket = null;
    this.openedAt = 0;
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = null;
    this.record.subscribed = false;
    this.dropped?.();
    healthChanged();
  }

  private scheduleRetry(): void {
    if (this.closed || this.retired) return;
    const ceiling = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** this.attempts);
    this.attempts += 1;
    this.setState('waiting');
    this.retryTimer = setTimeout(
      () => {
        this.retryTimer = null;
        this.connect();
      },
      ceiling / 2 + (Math.random() * ceiling) / 2,
    );
  }

  private clearRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private setState(state: RelayState): void {
    if (this.record.state === state) return;
    this.record.state = state;
    healthChanged();
  }
}
