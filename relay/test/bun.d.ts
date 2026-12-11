declare module 'bun:test' {
  interface Matchers {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
  }
  export function test(name: string, run: () => void | Promise<void>): void;
  export function expect(actual: unknown): Matchers;
  export const mock: { module(name: string, factory: () => Record<string, unknown>): void };
}

interface ServerWebSocket<T> {
  readonly data: T;
  send(data: string | ArrayBuffer | ArrayBufferView<ArrayBuffer>): number;
  close(code?: number): void;
}

declare const Bun: {
  readonly env: Record<string, string | undefined>;
  serve<T>(options: {
    hostname?: string;
    port?: number;
    fetch(request: Request, server: { upgrade(request: Request, options: { data: T }): boolean }): Response | undefined;
    websocket: {
      maxPayloadLength?: number;
      open?(ws: ServerWebSocket<T>): void;
      message(ws: ServerWebSocket<T>, message: string | Uint8Array<ArrayBuffer>): void;
      close?(ws: ServerWebSocket<T>): void;
    };
  }): { readonly port: number; stop(): void };
};
