import { MAX_FRAME, originAllowed, Room, routeOf } from './src/core';

interface Peer {
  route: string;
}

type Member = ServerWebSocket<Peer>;

const rooms = new Map<string, { sockets: Set<Member>; room: Room<Member> }>();

function roomOf(route: string): { sockets: Set<Member>; room: Room<Member> } {
  const existing = rooms.get(route);
  if (existing) return existing;
  const sockets = new Set<Member>();
  const created = { sockets, room: new Room(() => [...sockets]) };
  rooms.set(route, created);
  return created;
}

const server = Bun.serve<Peer>({
  hostname: 'localhost',
  port: Number(Bun.env.PORT ?? 8787),
  fetch(request, upgrader) {
    const route = routeOf(new URL(request.url).pathname);
    if (!route) return new Response(null, { status: 404 });
    if (!originAllowed(request.headers.get('Origin'))) return new Response(null, { status: 403 });
    if (rooms.get(route)?.room.full()) return new Response(null, { status: 503 });
    return upgrader.upgrade(request, { data: { route } }) ? undefined : new Response(null, { status: 426 });
  },
  websocket: {
    maxPayloadLength: MAX_FRAME,
    open(ws) {
      roomOf(ws.data.route).sockets.add(ws);
    },
    message(ws, message) {
      roomOf(ws.data.route).room.receive(ws, message);
    },
    close(ws) {
      const entry = rooms.get(ws.data.route);
      entry?.sockets.delete(ws);
      if (entry?.sockets.size === 0) rooms.delete(ws.data.route);
    },
  },
});

console.log(`Relay listening on ws://localhost:${server.port}`);
