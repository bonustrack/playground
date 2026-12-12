export const PAPER_W = 1200;
export const PAPER_H = 900;
export const PAPER = '#ffffff';
export const PALETTE = [
  '#1d1d1f',
  '#8e8e93',
  '#ffffff',
  '#e5322d',
  '#fb8c00',
  '#fdd835',
  '#43a047',
  '#1b5e20',
  '#29b6f6',
  '#1e5bd6',
  '#6a3fc1',
  '#ec4f8c',
  '#8d5524',
  '#f3c89b',
] as const;
export const PEN_SIZES = [5, 12, 26, 52] as const;
export const ERASER_SIZES = [18, 36, 70, 120] as const;
export const ERASER = -1;
export type Tool = 'pen' | 'eraser' | 'fill';

export interface StrokeOp {
  k: 's';
  id: number;
  c: number;
  w: number;
  pts: number[];
}

export interface FillOp {
  k: 'f';
  c: number;
  x: number;
  y: number;
  spans: string | null;
}

export type Op = StrokeOp | FillOp | { k: 'x' };
export type WireOp = (string | number)[];

const MAX_SPAN_CHARS = 40_000;
const SNAP_CHUNK_CHARS = 40_000;
const POINT_CHUNK = 900;

export function colorOf(index: number): string {
  return index === ERASER ? PAPER : (PALETTE[index] ?? PALETTE[0]);
}

export function factor(pressure: number): number {
  return 0.5 + (Math.max(0, Math.min(10, pressure)) / 10) * 0.7;
}

function clampInt(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : null;
}

function readPoints(values: readonly unknown[]): number[] | null {
  if (values.length % 3 !== 0 || values.length > 60_000) return null;
  const out: number[] = [];
  for (let index = 0; index < values.length; index += 3) {
    const x = clampInt(values[index], -50, PAPER_W + 50);
    const y = clampInt(values[index + 1], -50, PAPER_H + 50);
    const p = clampInt(values[index + 2], 0, 10);
    if (x === null || y === null || p === null) return null;
    out.push(x, y, p);
  }
  return out;
}

export function readWire(value: unknown): WireOp[] | null {
  if (!Array.isArray(value) || value.length > 4000) return null;
  const out: WireOp[] = [];
  for (const item of value) {
    if (!Array.isArray(item) || item.length === 0) return null;
    const kind = item[0];
    if (kind === 's') {
      const id = clampInt(item[1], 0, 1_000_000);
      const c = clampInt(item[2], ERASER, PALETTE.length - 1);
      const w = clampInt(item[3], 1, 200);
      const pts = readPoints(item.slice(4));
      if (id === null || c === null || w === null || !pts) return null;
      out.push(['s', id, c, w, ...pts]);
    } else if (kind === 'p') {
      const id = clampInt(item[1], 0, 1_000_000);
      const pts = readPoints(item.slice(2));
      if (id === null || !pts) return null;
      out.push(['p', id, ...pts]);
    } else if (kind === 'f') {
      const c = clampInt(item[1], 0, PALETTE.length - 1);
      const x = clampInt(item[2], 0, PAPER_W - 1);
      const y = clampInt(item[3], 0, PAPER_H - 1);
      const spans = typeof item[4] === 'string' && item[4].length <= MAX_SPAN_CHARS ? item[4] : '';
      if (c === null || x === null || y === null) return null;
      out.push(['f', c, x, y, spans]);
    } else if (kind === 'e') {
      const id = clampInt(item[1], 0, 1_000_000);
      if (id === null) return null;
      out.push(['e', id]);
    } else if (kind === 'u' || kind === 'x') {
      out.push([kind]);
    } else return null;
  }
  return out;
}

function mid(a: number, b: number): number {
  return (a + b) / 2;
}

export function strokeTail(ctx: CanvasRenderingContext2D, op: StrokeOp): void {
  const pts = op.pts;
  const last = pts.length / 3 - 1;
  if (last < 1) return;
  ctx.strokeStyle = colorOf(op.c);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.lineWidth = op.w * factor(pts[last * 3 + 2] ?? 7);
  ctx.moveTo(mid(pts[last * 3 - 3] ?? 0, pts[last * 3] ?? 0), mid(pts[last * 3 - 2] ?? 0, pts[last * 3 + 1] ?? 0));
  ctx.lineTo(pts[last * 3] ?? 0, pts[last * 3 + 1] ?? 0);
  ctx.stroke();
}

function strokeSegments(ctx: CanvasRenderingContext2D, op: StrokeOp, from: number, tail: boolean): void {
  const pts = op.pts;
  const count = pts.length / 3;
  if (count === 0) return;
  ctx.strokeStyle = colorOf(op.c);
  ctx.fillStyle = colorOf(op.c);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const x = (i: number): number => pts[i * 3] ?? 0;
  const y = (i: number): number => pts[i * 3 + 1] ?? 0;
  const w = (i: number): number => op.w * factor(pts[i * 3 + 2] ?? 7);
  if (count === 1) {
    if (from === 0) {
      ctx.beginPath();
      ctx.arc(x(0), y(0), w(0) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (from <= 1) {
    ctx.beginPath();
    ctx.lineWidth = w(0);
    ctx.moveTo(x(0), y(0));
    ctx.lineTo(mid(x(0), x(1)), mid(y(0), y(1)));
    ctx.stroke();
  }
  for (let i = Math.max(1, from - 1); i <= count - 2; i++) {
    ctx.beginPath();
    ctx.lineWidth = w(i);
    ctx.moveTo(mid(x(i - 1), x(i)), mid(y(i - 1), y(i)));
    ctx.quadraticCurveTo(x(i), y(i), mid(x(i), x(i + 1)), mid(y(i), y(i + 1)));
    ctx.stroke();
  }
  if (tail) strokeTail(ctx, op);
}

export function encodeSpans(rows: Map<number, number[]>): string {
  const parts: string[] = [];
  for (const [y, runs] of rows) parts.push(`${y.toString(36)}:${runs.map((value) => value.toString(36)).join('.')}`);
  return parts.join(';');
}

export function decodeSpans(text: string): Map<number, number[]> {
  const rows = new Map<number, number[]>();
  if (text === '') return rows;
  for (const part of text.split(';')) {
    const [head, body] = part.split(':');
    const y = Number.parseInt(head ?? '', 36);
    if (!Number.isFinite(y) || y < 0 || y >= PAPER_H || !body) continue;
    const runs = body.split('.').map((value) => Number.parseInt(value, 36));
    if (runs.some((value) => !Number.isFinite(value))) continue;
    rows.set(y, runs);
  }
  return rows;
}

function hexRgb(color: string): [number, number, number] {
  const value = Number.parseInt(color.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function floodRows(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sx: number,
  sy: number,
  fill: string,
): Map<number, number[]> | null {
  const start = (sy * width + sx) * 4;
  const tr = data[start] ?? 0;
  const tg = data[start + 1] ?? 0;
  const tb = data[start + 2] ?? 0;
  const [fr, fg, fb] = hexRgb(fill);
  if (Math.abs(tr - fr) + Math.abs(tg - fg) + Math.abs(tb - fb) < 12) return null;
  const mask = new Uint8Array(width * height);
  const near = (index: number): boolean => {
    const at = index * 4;
    return Math.abs((data[at] ?? 0) - tr) + Math.abs((data[at + 1] ?? 0) - tg) + Math.abs((data[at + 2] ?? 0) - tb) <= 90;
  };
  const stack: number[] = [sx, sy];
  while (stack.length > 0) {
    const y = stack.pop() ?? 0;
    let x = stack.pop() ?? 0;
    let index = y * width + x;
    while (x > 0 && mask[index - 1] === 0 && near(index - 1)) {
      x -= 1;
      index -= 1;
    }
    let upOpen = false;
    let downOpen = false;
    while (x < width && mask[index] === 0 && near(index)) {
      mask[index] = 1;
      if (y > 0) {
        const up = index - width;
        const free = mask[up] === 0 && near(up);
        if (free && !upOpen) stack.push(x, y - 1);
        upOpen = free;
      }
      if (y < height - 1) {
        const down = index + width;
        const free = mask[down] === 0 && near(down);
        if (free && !downOpen) stack.push(x, y + 1);
        downOpen = free;
      }
      x += 1;
      index += 1;
    }
  }
  const grown = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (mask[index] === 1) {
        grown[index] = 1;
        if (x > 0) grown[index - 1] = 1;
        if (x < width - 1) grown[index + 1] = 1;
        if (y > 0) grown[index - width] = 1;
        if (y < height - 1) grown[index + width] = 1;
      }
    }
  }
  const rows = new Map<number, number[]>();
  for (let y = 0; y < height; y++) {
    const runs: number[] = [];
    let x = 0;
    while (x < width) {
      if (grown[y * width + x] === 1) {
        const from = x;
        while (x < width && grown[y * width + x] === 1) x += 1;
        runs.push(from, x - from);
      } else x += 1;
    }
    if (runs.length > 0) rows.set(y, runs);
  }
  return rows;
}

function paintRows(ctx: CanvasRenderingContext2D, rows: Map<number, number[]>, color: string): void {
  ctx.fillStyle = color;
  for (const [y, runs] of rows)
    for (let index = 0; index < runs.length; index += 2) ctx.fillRect(runs[index] ?? 0, y, runs[index + 1] ?? 0, 1);
}

function computeFill(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): Map<number, number[]> | null {
  const image = ctx.getImageData(0, 0, PAPER_W, PAPER_H);
  return floodRows(image.data, PAPER_W, PAPER_H, x, y, color);
}

function opToWire(op: Op): WireOp[] {
  if (op.k === 'x') return [['x']];
  if (op.k === 'f') return [['f', op.c, op.x, op.y, op.spans ?? '']];
  const out: WireOp[] = [];
  for (let index = 0; index < op.pts.length || index === 0; index += POINT_CHUNK * 3) {
    const slice = op.pts.slice(index, index + POINT_CHUNK * 3);
    out.push(index === 0 ? ['s', op.id, op.c, op.w, ...slice] : ['p', op.id, ...slice]);
    if (op.pts.length === 0) break;
  }
  return out;
}

const MAX_PENDING_BYTES = 3 * 1024 * 1024;
const MAX_GAP = 128;
const SNAP_TTL = 15000;
const MAX_TRANSFERS = 3;
const wireSize = (ops: readonly WireOp[]): number => new TextEncoder().encode(JSON.stringify(ops)).byteLength;

export class InkStore {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  ops: Op[] = [];
  seq = 0;
  synced: boolean;
  version = 0;
  sent = 0;
  private lastId = 0;
  private buffered = new Map<number, { ops: WireOp[]; bytes: number }>();
  private pendingBytes = 0;
  private gapSince = 0;
  private snapParts = new Map<string, { q: number; of: number; expires: number; bytes: number; parts: Map<number, WireOp[]> }>();
  private listeners = new Set<() => void>();

  constructor(synced: boolean) {
    this.synced = synced;
    this.canvas = document.createElement('canvas');
    this.canvas.width = PAPER_W;
    this.canvas.height = PAPER_H;
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.replay();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private changed(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }

  private stroke(id: number): StrokeOp | null {
    for (let index = this.ops.length - 1; index >= 0; index--) {
      const op = this.ops[index];
      if (op?.k === 's' && op.id === id) return op;
    }
    return null;
  }

  replay(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, PAPER_W, PAPER_H);
    let from = 0;
    for (let index = this.ops.length - 1; index >= 0; index--) {
      if (this.ops[index]?.k === 'x') {
        from = index + 1;
        break;
      }
    }
    for (const op of this.ops.slice(from)) this.paint(op, 0, true);
  }

  private paint(op: Op, from: number, tail = false): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (op.k === 's') strokeSegments(ctx, op, from, tail);
    else if (op.k === 'f') {
      const color = colorOf(op.c);
      const rows = op.spans ? decodeSpans(op.spans) : computeFill(ctx, op.x, op.y, color);
      if (rows) paintRows(ctx, rows, color);
    } else {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, PAPER_W, PAPER_H);
    }
  }

  apply(wire: readonly WireOp[]): void {
    let redraw = false;
    for (const item of wire) {
      const kind = item[0];
      if (kind === 's') {
        const op: StrokeOp = { k: 's', id: Number(item[1]), c: Number(item[2]), w: Number(item[3]), pts: item.slice(4).map(Number) };
        this.ops.push(op);
        if (!redraw) this.paint(op, 0);
      } else if (kind === 'p') {
        const op = this.stroke(Number(item[1]));
        if (!op) continue;
        const before = op.pts.length / 3;
        for (const value of item.slice(2)) op.pts.push(Number(value));
        if (!redraw) this.paint(op, before);
      } else if (kind === 'e') {
        const op = this.stroke(Number(item[1]));
        if (op && !redraw && this.ctx) strokeTail(this.ctx, op);
      } else if (kind === 'f') {
        const op: FillOp = {
          k: 'f',
          c: Number(item[1]),
          x: Number(item[2]),
          y: Number(item[3]),
          spans: typeof item[4] === 'string' && item[4] !== '' ? item[4] : null,
        };
        this.ops.push(op);
        if (!redraw) this.paint(op, 0);
      } else if (kind === 'u') {
        this.ops.pop();
        redraw = true;
      } else if (kind === 'x') {
        this.ops.push({ k: 'x' });
        if (!redraw) this.paint({ k: 'x' }, 0);
      }
    }
    if (redraw) this.replay();
    this.changed();
  }

  fillSpans(x: number, y: number, c: number): string | null | false {
    const ctx = this.ctx;
    if (!ctx) return false;
    const rows = computeFill(ctx, x, y, colorOf(c));
    if (!rows) return false;
    const text = encodeSpans(rows);
    return text.length <= MAX_SPAN_CHARS ? text : null;
  }

  needsSnapshot(now = performance.now()): boolean {
    if (this.buffered.size && now - this.gapSince >= SNAP_TTL) this.resetPending();
    for (const [id, entry] of this.snapParts) {
      if (entry.expires > now) continue;
      this.snapParts.delete(id);
      this.pendingBytes -= entry.bytes;
      this.synced = false;
    }
    return !this.synced || this.buffered.size > 0;
  }

  private resetPending(): void {
    this.buffered.clear();
    this.snapParts.clear();
    this.pendingBytes = 0;
    this.synced = false;
  }

  receive(q: number, wire: readonly WireOp[]): 'ok' | 'gap' | 'old' {
    if (!Number.isSafeInteger(q) || q <= this.seq) return 'old';
    this.needsSnapshot();
    if ((!this.synced && !(this.seq === 0 && q === 1)) || q !== this.seq + 1) {
      if (this.buffered.has(q)) return 'gap';
      const bytes = wireSize(wire);
      const pendingBase = Math.max(this.seq, ...[...this.snapParts.values()].map((snap) => snap.q));
      if (q - pendingBase > MAX_GAP || this.buffered.size >= MAX_GAP) {
        this.synced = false;
        return 'gap';
      }
      if (this.pendingBytes + bytes > MAX_PENDING_BYTES) {
        this.resetPending();
        return 'gap';
      }
      if (!this.buffered.size) this.gapSince = performance.now();
      this.pendingBytes += bytes;
      this.buffered.set(q, { ops: [...wire], bytes });
      return 'gap';
    }
    this.synced = true;
    this.seq = q;
    this.apply(wire);
    this.drain();
    return 'ok';
  }

  private drain(): void {
    for (;;) {
      const next = this.buffered.get(this.seq + 1);
      if (!next) break;
      this.buffered.delete(this.seq + 1);
      this.seq += 1;
      this.pendingBytes -= next.bytes;
      this.apply(next.ops);
    }
    for (const [q, entry] of this.buffered)
      if (q <= this.seq) {
        this.pendingBytes -= entry.bytes;
        this.buffered.delete(q);
      }
  }

  receiveSnap(id: string, q: number, index: number, of: number, wire: readonly WireOp[]): boolean {
    if (
      typeof id !== 'string' ||
      !id ||
      id.length > 129 ||
      !Number.isSafeInteger(q) ||
      q < this.seq ||
      !Number.isSafeInteger(of) ||
      of < 1 ||
      of > 64 ||
      !Number.isSafeInteger(index) ||
      index < 0 ||
      index >= of
    )
      return false;
    this.needsSnapshot();
    if (this.synced && q === this.seq) return false;
    const known = this.snapParts.get(id);
    if (known && (known.q !== q || known.of !== of || known.parts.has(index))) return false;
    const bytes = wireSize(wire);
    if ((!known && this.snapParts.size >= MAX_TRANSFERS) || this.pendingBytes + bytes > MAX_PENDING_BYTES) {
      this.resetPending();
      return false;
    }
    const entry = known ?? { q, of, bytes: 0, expires: performance.now() + SNAP_TTL, parts: new Map<number, WireOp[]>() };
    entry.parts.set(index, [...wire]);
    entry.bytes += bytes;
    this.pendingBytes += bytes;
    this.snapParts.set(id, entry);
    if (entry.parts.size < of) return false;
    for (const part of this.snapParts.values()) this.pendingBytes -= part.bytes;
    this.snapParts.clear();
    const all: WireOp[] = [];
    for (let part = 0; part < entry.of; part++) all.push(...(entry.parts.get(part) ?? []));
    this.ops = [];
    this.replayFrom(all);
    this.seq = q;
    this.synced = true;
    this.drain();
    this.changed();
    return true;
  }

  private replayFrom(wire: readonly WireOp[]): void {
    this.ops = [];
    for (const item of wire) {
      const kind = item[0];
      if (kind === 's')
        this.ops.push({ k: 's', id: Number(item[1]), c: Number(item[2]), w: Number(item[3]), pts: item.slice(4).map(Number) });
      else if (kind === 'p') {
        const op = this.stroke(Number(item[1]));
        if (op) for (const value of item.slice(2)) op.pts.push(Number(value));
      } else if (kind === 'f')
        this.ops.push({
          k: 'f',
          c: Number(item[1]),
          x: Number(item[2]),
          y: Number(item[3]),
          spans: typeof item[4] === 'string' && item[4] !== '' ? item[4] : null,
        });
      else if (kind === 'x') this.ops.push({ k: 'x' });
    }
    this.replay();
  }

  snapshot(): WireOp[][] {
    const chunks: WireOp[][] = [];
    let current: WireOp[] = [];
    let size = 0;
    for (const op of this.ops) {
      for (const item of opToWire(op)) {
        const length = JSON.stringify(item).length;
        if (size + length > SNAP_CHUNK_CHARS && current.length > 0) {
          chunks.push(current);
          current = [];
          size = 0;
        }
        current.push(item);
        size += length;
      }
    }
    chunks.push(current);
    return chunks;
  }

  nextStrokeId(): number {
    let top = 0;
    for (const op of this.ops) if (op.k === 's' && op.id > top) top = op.id;
    this.lastId = Math.max(this.lastId, top) + 1;
    return this.lastId;
  }

  isBlank(): boolean {
    return this.ops.every((op) => op.k === 'x') || this.ops.length === 0;
  }

  thumb(width = 320): string | null {
    try {
      const small = document.createElement('canvas');
      small.width = width;
      small.height = Math.round((width * PAPER_H) / PAPER_W);
      const ctx = small.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(this.canvas, 0, 0, small.width, small.height);
      return small.toDataURL('image/webp', 0.8);
    } catch {
      return null;
    }
  }

  inkCount(): number {
    const ctx = this.ctx;
    if (!ctx) return 0;
    const data = ctx.getImageData(0, 0, PAPER_W, PAPER_H).data;
    let count = 0;
    for (let index = 0; index < data.length; index += 16)
      if ((data[index] ?? 255) < 200 || (data[index + 1] ?? 255) < 200 || (data[index + 2] ?? 255) < 200) count += 1;
    return count;
  }
}
