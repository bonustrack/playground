import { DurableObject } from 'cloudflare:workers';
import { originAllowed, PING, PONG, Room, routeOf } from './core';

export interface Env {
  ROOMS: DurableObjectNamespace;
}

export class RelayRoom extends DurableObject<Env> {
  private readonly room = new Room(() => this.ctx.getWebSockets());

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  override fetch(): Response {
    if (this.room.full()) return new Response(null, { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override webSocketMessage(ws: WebSocket, message: ArrayBuffer | string): void {
    this.room.receive(ws, message);
  }

  override webSocketClose(ws: WebSocket): void {
    try {
      ws.close();
    } catch {
      return;
    }
  }
}

export default {
  fetch(request: Request, env: Env): Response | Promise<Response> {
    const route = routeOf(new URL(request.url).pathname);
    if (!route || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response(null, { status: 404 });
    if (!originAllowed(request.headers.get('Origin'))) return new Response(null, { status: 403 });
    return env.ROOMS.getByName(route).fetch('https://room/', { headers: { Upgrade: 'websocket' } });
  },
};
