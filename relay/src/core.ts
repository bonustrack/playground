export type Frame = string | ArrayBuffer | ArrayBufferView<ArrayBuffer>;

export interface Socket {
  send(data: Frame): unknown;
  close(code?: number): void;
}

const UNIT = 4096;
export const FRAME_SIZES: readonly number[] = [UNIT, UNIT * 4, UNIT * 16];
export const MAX_FRAME = UNIT * 16;
export const MAX_SOCKETS = 32;
export const PING = 'ping';
export const PONG = 'pong';
export const CLOSE_UNSUPPORTED = 1003;
export const CLOSE_POLICY = 1008;
export const CLOSE_TOO_BIG = 1009;

const BURST = 320;
const REFILL_PER_SECOND = 2;
const ROUTE = /^\/([\w-]{43})$/;
const ORIGINS: ReadonlySet<string> = new Set(['https://meet.metro.box']);
const DEV_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;
const NETLIFY_ORIGIN = /^https:\/\/(?:[a-z0-9-]+--)?pg-livenet\.netlify\.app$/;

export const routeOf = (pathname: string): string | null => ROUTE.exec(pathname)?.[1] ?? null;

export const originAllowed = (origin: string | null): boolean => origin !== null && (ORIGINS.has(origin) || DEV_ORIGIN.test(origin) || NETLIFY_ORIGIN.test(origin));

function trySend(socket: Socket, data: Frame): boolean {
  try {
    socket.send(data);
    return true;
  } catch {
    return false;
  }
}

export class Room<S extends Socket> {
  private readonly sockets: () => readonly S[];
  private readonly now: () => number;
  private readonly budgets = new WeakMap<S, { tokens: number; at: number }>();

  constructor(sockets: () => readonly S[], now: () => number = Date.now) {
    this.sockets = sockets;
    this.now = now;
  }

  full(): boolean {
    return this.sockets().length >= MAX_SOCKETS;
  }

  receive(from: S, data: Frame): void {
    if (data === PING) {
      trySend(from, PONG);
      return;
    }
    if (typeof data === 'string') {
      from.close(CLOSE_UNSUPPORTED);
      return;
    }
    if (data.byteLength > MAX_FRAME) {
      from.close(CLOSE_TOO_BIG);
      return;
    }
    if (!FRAME_SIZES.includes(data.byteLength) || !this.spend(from, data.byteLength / UNIT)) {
      from.close(CLOSE_POLICY);
      return;
    }
    for (const socket of this.sockets()) if (socket !== from) trySend(socket, data);
  }

  private spend(socket: S, cost: number): boolean {
    const now = this.now();
    const budget = this.budgets.get(socket) ?? { tokens: BURST, at: now };
    budget.tokens = Math.min(BURST, budget.tokens + ((now - budget.at) / 1000) * REFILL_PER_SECOND) - cost;
    budget.at = now;
    this.budgets.set(socket, budget);
    return budget.tokens >= 0;
  }
}
