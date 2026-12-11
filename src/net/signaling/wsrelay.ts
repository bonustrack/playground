import { clockNow } from './clock';
import { dayOf, type RoomKeys } from './seal';
import { SocketTransport } from './transport';

const PING_MS = 30000;
const PONG_TIMEOUT_MS = 10000;

const noop = (): void => undefined;

export class WsRelay extends SocketTransport {
  private readonly keys: RoomKeys;
  private day = -1;
  private route = '';
  private routing = false;
  private pingAt = 0;

  constructor(url: string, keys: RoomKeys) {
    super('ws', url);
    this.keys = keys;
  }

  protected override endpoint(): string | null {
    if (this.stale()) {
      this.retarget();
      return null;
    }
    return this.route ? `${this.url}/${this.route}` : null;
  }

  protected opened(): void {
    this.pingAt = 0;
    this.confirm();
    this.replay();
  }

  protected override watch(): void {
    const now = Date.now();
    if (this.stale()) this.retarget();
    else if (this.pingAt > this.lastRxAt && now - this.pingAt > PONG_TIMEOUT_MS) this.restart('relay stopped answering');
    else if (now - Math.max(this.lastRxAt, this.pingAt) > PING_MS) {
      this.pingAt = now;
      this.socket?.send('ping');
    }
  }

  protected transmit(topic: string, payload: string): void {
    const { route, socket } = this;
    if (!socket) return;
    this.keys.seal(route, topic, payload).then((frame) => {
      if (frame && this.socket === socket && socket.readyState === WebSocket.OPEN) socket.send(frame);
    }, noop);
  }

  protected received(data: string | ArrayBuffer): void {
    const { route } = this;
    if (typeof data === 'string') return;
    this.keys.open(route, data).then((message) => {
      if (message && route === this.route) this.deliver(...message);
    }, noop);
  }

  private stale(): boolean {
    return dayOf(clockNow()) !== this.day;
  }

  private retarget(): void {
    if (this.routing) return;
    const day = dayOf(clockNow());
    this.routing = true;
    this.keys.route(day).then(
      (route) => {
        this.routing = false;
        if (this.closed || this.retired || day === this.day) return;
        this.day = day;
        this.route = route;
        if (this.socket) this.restart('new day');
        this.reconnectNow();
      },
      () => {
        this.routing = false;
      },
    );
  }
}
