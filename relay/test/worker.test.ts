import { expect, mock, test } from 'bun:test';
import { FRAME_SIZES, MAX_SOCKETS, PING, PONG } from '../src/core';

mock.module('cloudflare:workers', () => ({
  DurableObject: class {
    readonly ctx: unknown;
    readonly env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

class Pair {
  readonly request: string;
  readonly response: string;
  constructor(request: string, response: string) {
    this.request = request;
    this.response = response;
  }
}

Object.assign(globalThis, {
  WebSocketRequestResponsePair: Pair,
  WebSocketPair: class {
    0 = { side: 'client' };
    1 = { side: 'server' };
  },
});

const { default: worker, RelayRoom } = await import('../src/worker');

const route = 'k'.repeat(43);

function forwardEnv() {
  const calls: Array<{ name: string; input: string; headers: Record<string, string> }> = [];
  const env = {
    ROOMS: {
      getByName: (name: string) => ({
        fetch: (input: string, init?: RequestInit) => {
          calls.push({ name, input, headers: Object.fromEntries(new Headers(init?.headers).entries()) });
          return Promise.resolve(new Response(null, { status: 204 }));
        },
      }),
    },
  };
  return { env, calls };
}

const upgrade = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://relay.meet.metro.box${path}`, {
    headers: {
      Upgrade: 'websocket',
      Origin: 'https://meet.metro.box',
      'CF-Connecting-IP': '203.0.113.7',
      'User-Agent': 'Mozilla/5.0 (Test)',
      'X-Forwarded-For': '203.0.113.7',
      ...headers,
    },
  });

test('the Worker hands the room only an upgrade, without IP, user agent or origin', async () => {
  const { env, calls } = forwardEnv();
  const response = await worker.fetch(upgrade(`/${route}`), env);
  expect(response.status).toBe(204);
  expect(calls).toEqual([{ name: route, input: 'https://room/', headers: { upgrade: 'websocket' } }]);
});

test('the Worker turns away other sites, other paths and plain requests without details', async () => {
  const { env, calls } = forwardEnv();
  const cases: Array<[Request, number]> = [
    [upgrade(`/${route}`, { Origin: 'https://evil.com' }), 403],
    [upgrade('/my-room'), 404],
    [upgrade(`/${route}`, { Upgrade: 'h2c' }), 404],
    [new Request(`https://relay.meet.metro.box/${route}`), 404],
  ];
  for (const [request, status] of cases) {
    const response = await worker.fetch(request, env);
    expect(response.status).toBe(status);
    expect(await response.text()).toBe('');
  }
  expect(calls.length).toBe(0);
});

function fakeState(count: number) {
  const sockets = Array.from({ length: count }, () => ({
    received: [] as unknown[],
    send(data: unknown) {
      this.received.push(data);
    },
    close() {},
  }));
  const accepted: unknown[] = [];
  let autoResponse: Pair | undefined;
  const ctx = {
    getWebSockets: () => sockets,
    acceptWebSocket: (ws: unknown) => accepted.push(ws),
    setWebSocketAutoResponse: (pair: Pair) => {
      autoResponse = pair;
    },
  };
  return { ctx, sockets, accepted, autoResponse: () => autoResponse };
}

test('the room answers pings without waking up and fans frames out to the others', () => {
  const state = fakeState(3);
  const room = new RelayRoom(state.ctx as unknown as DurableObjectState, forwardEnv().env);
  expect(state.autoResponse()).toEqual(new Pair(PING, PONG));
  const frame = new ArrayBuffer(FRAME_SIZES[0]!);
  room.webSocketMessage(state.sockets[0] as unknown as WebSocket, frame);
  expect(state.sockets.map((socket) => socket.received.length)).toEqual([0, 1, 1]);
});

test('the room accepts sockets for hibernation until it is full', () => {
  const open = fakeState(1);
  const response = new RelayRoom(open.ctx as unknown as DurableObjectState, forwardEnv().env).fetch();
  expect(response.status).toBe(101);
  expect(open.accepted).toEqual([{ side: 'server' }]);
  const full = fakeState(MAX_SOCKETS);
  expect(new RelayRoom(full.ctx as unknown as DurableObjectState, forwardEnv().env).fetch().status).toBe(503);
  expect(full.accepted.length).toBe(0);
});
