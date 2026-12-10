import { genId } from '@trystero-p2p/core';
import { clockSeconds, noteClockRejection } from './clock';
import { topicKind, type EventSigner } from './events';
import { SocketTransport } from './transport';

const SUBSCRIBE_WINDOW_S = 60;
const STALL_MS = 12000;
const RESUBSCRIBE_MS = 5000;
const RESUBSCRIBE_MAX_MS = 80000;
const SUBSCRIPTION_STABLE_MS = 30000;
const COOLDOWN_MIN_MS = 15000;
const COOLDOWN_MAX_MS = 120000;
const SLOW_EOSE_REPLAY_MS = 1000;
const TERMINAL_REJECTION = /^(blocked|restricted|auth-required|pow):/;
const CLOCK_REJECTION = /created_at|expired|too (?:early|late|old)|in the (?:future|past)|timestamp/i;

const isTopicTag = (tag: unknown): tag is [string, string] => Array.isArray(tag) && tag[0] === 'x' && typeof tag[1] === 'string';

export class NostrRelay extends SocketTransport {
  private readonly subId = genId(24);
  private reqQueued = false;
  private reqActive = false;
  private reqSentAt = 0;
  private awaitingEose = false;
  private readonly pendingOk = new Map<string, number>();
  private cooldownMs = 0;
  private cooldownUntil = 0;
  private closedStreak = 0;
  private resubscribeTimer: ReturnType<typeof setTimeout> | null = null;
  private cooldownTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(url: string) {
    super('nostr', url);
  }

  override close(): void {
    this.clearTimers();
    super.close();
  }

  protected opened(): void {
    this.reqActive = false;
    this.sendReq();
    this.replay();
  }

  protected override dropped(): void {
    this.pendingOk.clear();
    this.reqActive = false;
    this.awaitingEose = false;
    this.clearTimers();
  }

  protected override watch(): void {
    const now = Date.now();
    const stalled = (since: number) => now - since > STALL_MS && this.lastRxAt <= since;
    if (this.awaitingEose && stalled(this.reqSentAt)) {
      this.restart('relay stopped answering subscriptions');
      return;
    }
    for (const [id, sentAt] of this.pendingOk) {
      if (stalled(sentAt)) {
        this.restart('relay stopped answering publishes');
        return;
      }
      if (now - sentAt > STALL_MS * 3) this.pendingOk.delete(id);
    }
  }

  protected topicsChanged(): void {
    if (this.reqQueued) return;
    this.reqQueued = true;
    queueMicrotask(() => {
      this.reqQueued = false;
      this.sendReq();
    });
  }

  protected transmit(topic: string, payload: string, announce: boolean, signer: EventSigner): void {
    if (Date.now() < this.cooldownUntil) return;
    const createdAt = clockSeconds();
    const signed = announce ? signer.announce(topic, payload, createdAt) : signer.sign(topic, payload, createdAt);
    signed.then(
      (event) => {
        const ws = this.socket;
        if (!ws || ws.readyState !== WebSocket.OPEN || (announce && !this.topics.has(topic))) return;
        ws.send(event.text);
        this.pendingOk.set(event.id, Date.now());
      },
      (error: unknown) => this.fail(error instanceof Error ? error.message : 'could not sign event'),
    );
  }

  protected received(data: string): void {
    let message: unknown;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (!Array.isArray(message)) return;
    const [type, first, second, third] = message as unknown[];
    if (type === 'EVENT') {
      if (first === this.subId) this.onEvent(second);
    } else if (type === 'EOSE') {
      if (first === this.subId) this.onEose();
    } else if (type === 'OK') {
      if (typeof first === 'string') this.pendingOk.delete(first);
      if (second === true) this.cooldownMs = 0;
      else if (second === false) this.onRejected(typeof third === 'string' ? third : '');
    } else if (type === 'CLOSED') {
      if (first === this.subId) this.onClosed(typeof second === 'string' ? second : '');
    } else if (type === 'NOTICE' && typeof first === 'string') {
      this.fail(`notice: ${first}`);
    }
  }

  private sendReq(): void {
    const ws = this.socket;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    this.clearResubscribe();
    const topics = [...this.topics.keys()];
    if (topics.length === 0) {
      if (this.reqActive) ws.send(JSON.stringify(['CLOSE', this.subId]));
      this.reqActive = false;
      this.awaitingEose = false;
      return;
    }
    const filter = { kinds: [...new Set(topics.map(topicKind))], since: Math.max(0, clockSeconds() - SUBSCRIBE_WINDOW_S), '#x': topics };
    ws.send(JSON.stringify(['REQ', this.subId, filter]));
    this.reqActive = true;
    this.reqSentAt = Date.now();
    this.awaitingEose = true;
  }

  private onEvent(event: unknown): void {
    if (event === null || typeof event !== 'object') return;
    const { tags, content } = event as { tags?: unknown; content?: unknown };
    if (typeof content !== 'string' || !Array.isArray(tags)) return;
    const tag = (tags as unknown[]).find(isTopicTag);
    if (tag) this.deliver(tag[1], content);
  }

  private onEose(): void {
    if (!this.awaitingEose) return;
    this.awaitingEose = false;
    this.confirm();
    if (Date.now() - this.reqSentAt >= SLOW_EOSE_REPLAY_MS) this.replay();
  }

  private onRejected(reason: string): void {
    if (TERMINAL_REJECTION.test(reason)) this.retire(reason);
    else if (reason.startsWith('rate-limited:')) this.coolDown(reason);
    else if (!reason.startsWith('duplicate:')) {
      if (CLOCK_REJECTION.test(reason)) noteClockRejection(this.url);
      this.fail(reason || 'event rejected');
    }
  }

  private onClosed(reason: string): void {
    this.reqActive = false;
    this.awaitingEose = false;
    if (TERMINAL_REJECTION.test(reason)) {
      this.retire(reason);
      return;
    }
    if (reason.startsWith('rate-limited:')) this.coolDown(reason);
    else this.fail(reason || 'subscription closed');
    if (Date.now() - this.reqSentAt >= SUBSCRIPTION_STABLE_MS) this.closedStreak = 0;
    const delay = Math.min(RESUBSCRIBE_MAX_MS, RESUBSCRIBE_MS * 2 ** this.closedStreak);
    this.closedStreak += 1;
    this.clearResubscribe();
    this.resubscribeTimer = setTimeout(
      () => {
        this.resubscribeTimer = null;
        this.sendReq();
      },
      Math.max(delay, this.cooldownUntil - Date.now()),
    );
  }

  private coolDown(reason: string): void {
    this.cooldownMs = Math.min(COOLDOWN_MAX_MS, Math.max(COOLDOWN_MIN_MS, this.cooldownMs * 2));
    this.cooldownUntil = Date.now() + this.cooldownMs;
    this.fail(reason);
    if (this.cooldownTimer) clearTimeout(this.cooldownTimer);
    this.cooldownTimer = setTimeout(() => {
      this.cooldownTimer = null;
      this.replay();
    }, this.cooldownMs);
  }

  private clearResubscribe(): void {
    if (this.resubscribeTimer) clearTimeout(this.resubscribeTimer);
    this.resubscribeTimer = null;
  }

  private clearTimers(): void {
    this.clearResubscribe();
    if (this.cooldownTimer) clearTimeout(this.cooldownTimer);
    this.cooldownTimer = null;
  }
}
