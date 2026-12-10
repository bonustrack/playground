import { SocketTransport } from './transport';

export class WsRelay extends SocketTransport {
  constructor(url: string) {
    super('ws', url);
  }

  protected opened(): void {
    for (const topic of this.topics.keys()) this.write({ type: 'subscribe', topic });
    this.confirm();
    this.replay();
  }

  protected topicsChanged(topic: string, added: boolean): void {
    this.write({ type: added ? 'subscribe' : 'unsubscribe', topic });
  }

  protected transmit(topic: string, payload: string): void {
    this.write({ type: 'publish', topic, payload });
  }

  protected received(data: string): void {
    let message: unknown;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (message === null || typeof message !== 'object') return;
    const { topic, payload } = message as { topic?: unknown; payload?: unknown };
    if (typeof topic !== 'string' || payload === undefined) return;
    this.deliver(topic, typeof payload === 'string' ? payload : JSON.stringify(payload));
  }

  private write(message: { type: 'subscribe' | 'unsubscribe' | 'publish'; topic: string; payload?: string }): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }
}
