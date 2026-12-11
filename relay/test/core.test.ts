import { expect, test } from 'bun:test';
import {
  CLOSE_POLICY,
  CLOSE_TOO_BIG,
  CLOSE_UNSUPPORTED,
  FRAME_SIZES,
  MAX_FRAME,
  MAX_SOCKETS,
  originAllowed,
  PING,
  PONG,
  Room,
  routeOf,
  type Frame,
} from '../src/core';

class FakeSocket {
  readonly received: Frame[] = [];
  closedWith: number | null = null;
  broken = false;

  send(data: Frame): void {
    if (this.broken) throw new Error('closed');
    this.received.push(data);
  }

  close(code = 1005): void {
    this.closedWith = code;
  }
}

function setup(count: number, clock = { now: 0 }) {
  const sockets = Array.from({ length: count }, () => new FakeSocket());
  return {
    sockets,
    clock,
    room: new Room(
      () => sockets,
      () => clock.now,
    ),
  };
}

const frame = (size = 4096): ArrayBuffer => new ArrayBuffer(size);

test('a frame reaches every other socket of the room and is never echoed', () => {
  const { sockets, room } = setup(3);
  const [a, b, c] = sockets;
  const data = frame();
  room.receive(a!, data);
  expect(a!.received.length).toBe(0);
  expect(b!.received).toEqual([data]);
  expect(c!.received).toEqual([data]);
  expect(sockets.every((socket) => socket.closedWith === null)).toBe(true);
});

test('ping is answered with pong to the sender only', () => {
  const { sockets, room } = setup(2);
  room.receive(sockets[0]!, PING);
  expect(sockets[0]!.received).toEqual([PONG]);
  expect(sockets[1]!.received.length).toBe(0);
});

test('every allowed frame size passes and nothing else does', () => {
  for (const size of FRAME_SIZES) {
    const { sockets, room } = setup(2);
    room.receive(sockets[0]!, new Uint8Array(size));
    expect(sockets[1]!.received.length).toBe(1);
  }
  const cases: Array<[Frame, number]> = [
    ['hello', CLOSE_UNSUPPORTED],
    [frame(100), CLOSE_POLICY],
    [frame(4097), CLOSE_POLICY],
    [frame(MAX_FRAME + 4096), CLOSE_TOO_BIG],
  ];
  for (const [data, code] of cases) {
    const { sockets, room } = setup(2);
    room.receive(sockets[0]!, data);
    expect(sockets[0]!.closedWith).toBe(code);
    expect(sockets[1]!.received.length).toBe(0);
  }
});

test('a flooding socket is closed, while a join burst followed by steady traffic is fine', () => {
  const { sockets, clock, room } = setup(2);
  const [flood, steady] = [sockets[0]!, sockets[1]!];
  let sent = 0;
  while (flood.closedWith === null && sent < 1000) {
    room.receive(flood, frame());
    sent += 1;
  }
  expect(flood.closedWith).toBe(CLOSE_POLICY);
  expect(sent).toBe(321);
  for (let i = 0; i < 300; i++) room.receive(steady, frame());
  for (let second = 0; second < 600; second++) {
    clock.now += 1000;
    room.receive(steady, frame());
    if (second % 2 === 0) room.receive(steady, frame());
  }
  expect(steady.closedWith).toBe(null);
});

test('big frames cost more of the budget than small ones', () => {
  const { sockets, room } = setup(2);
  let sent = 0;
  while (sockets[0]!.closedWith === null && sent < 100) {
    room.receive(sockets[0]!, frame(MAX_FRAME));
    sent += 1;
  }
  expect(sent).toBe(21);
});

test('one broken socket does not stop delivery to the others', () => {
  const { sockets, room } = setup(3);
  sockets[1]!.broken = true;
  room.receive(sockets[0]!, frame());
  expect(sockets[2]!.received.length).toBe(1);
});

test('a room is full at the socket limit', () => {
  expect(setup(MAX_SOCKETS - 1).room.full()).toBe(false);
  expect(setup(MAX_SOCKETS).room.full()).toBe(true);
});

test('routes are opaque 43 character tokens and nothing else', () => {
  const token = 'Ab0_-'.repeat(8) + 'xyz';
  expect(routeOf(`/${token}`)).toBe(token);
  for (const path of ['/', '/my-room', `/${token}x`, `/${token}/`, `/${token.slice(1)}`, `/a/${token}`, `/${token.slice(0, 42)}.`]) {
    expect(routeOf(path)).toBe(null);
  }
});

test('only the app and local development may connect', () => {
  for (const origin of [
    'https://meet.metro.box',
    'https://pg-livenet.netlify.app',
    'https://deploy-preview-12--pg-livenet.netlify.app',
    'http://localhost:5173',
    'http://127.0.0.1:5350',
    'http://localhost',
  ]) {
    expect(originAllowed(origin)).toBe(true);
  }
  for (const origin of [
    null,
    '',
    'http://meet.metro.box',
    'https://meet.metro.box.evil.com',
    'https://evil.com',
    'http://localhost.evil.com',
    'https://pg-livenet.netlify.app.evil.com',
    'https://evil--pg-livenet.netlify.app.evil.com',
    'https://other.netlify.app',
    'http://pg-livenet.netlify.app',
    'null',
  ]) {
    expect(originAllowed(origin)).toBe(false);
  }
});
