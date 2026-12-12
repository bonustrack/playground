import type { Pose } from './face';
import { bodyAnchor, type BodyFrame } from './mesh';

const MIN_CUTOFF = 0.8;
const BETA = 2;
const DERIVATIVE_CUTOFF = 1.2;
const LOOKAHEAD_S = 0.05;
const BLEND_MS = 200;
const VISIBLE = 0.5;
const SPAN = 4.6;
const DROP = 3;
const MIN_HEIGHT = 0.9 * SPAN;
const RIGHT = 3;
const LEFT = 4;

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

const smoothing = (cutoff: number, dt: number): number => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

export interface Shoulders {
  update: (points: Float32Array | null, width: number, height: number, now: number) => void;
  frame: (pose: Pose, now: number) => BodyFrame;
  trusted: () => boolean;
  hands: (now: number) => Float32Array | null;
  reset: () => void;
}

export function createShoulders(): Shoulders {
  const value = new Float64Array(4);
  const speed = new Float64Array(4);
  const hands = new Float32Array(12);
  let seenAt = -1;
  let valid = false;
  let trust = -1;
  let shownAt = -1;
  return {
    update(points, width, height, now) {
      if (!points || at(points, RIGHT * 3 + 2) < VISIBLE || at(points, LEFT * 3 + 2) < VISIBLE) {
        valid = false;
        return;
      }
      const raw = [at(points, LEFT * 3) * width, at(points, LEFT * 3 + 1) * height, at(points, RIGHT * 3) * width, at(points, RIGHT * 3 + 1) * height];
      const dt = valid && seenAt >= 0 ? Math.min(0.5, Math.max(0.001, (now - seenAt) / 1000)) : 0;
      const unit = Math.max(1, Math.hypot((raw[2] ?? 0) - (raw[0] ?? 0), (raw[3] ?? 0) - (raw[1] ?? 0)) / SPAN);
      hands.fill(0);
      for (const side of [0, 1]) {
        const wrist = 7 + side;
        const base = side * 6;
        const depth = (id: number): number => at(points, points.length * 0.75 + id + side);
        if (depth(7) > depth(3) - 0.08 || depth(7) > depth(5) + 0.02) continue;
        if ([7, 9, 11, 13].some((id) => at(points, (id + side) * 3 + 2) < 0.68)) continue;
        const x = at(points, wrist * 3) * width;
        const y = at(points, wrist * 3 + 1) * height;
        const tip = (axis: number): number => (at(points, (9 + side) * 3 + axis) + at(points, (11 + side) * 3 + axis)) * 0.5;
        const tx = tip(0) * width;
        const ty = tip(1) * height;
        const length = Math.hypot(x - tx, y - ty);
        if (length < unit * 0.26 || length > unit * 2.7 || tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
        const radius = Math.min(unit * 0.65, Math.max(unit * 0.28, length * 0.48));
        hands.set([x, y, radius, tx, ty, 1], base);
      }
      raw.forEach((next, slot) => {
        if (dt === 0) {
          value[slot] = next;
          speed[slot] = 0;
          return;
        }
        const previous = at(value, slot);
        const velocity = at(speed, slot) + smoothing(DERIVATIVE_CUTOFF, dt) * ((next - previous) / dt - at(speed, slot));
        speed[slot] = velocity;
        value[slot] = previous + smoothing(MIN_CUTOFF + (BETA * Math.abs(velocity)) / unit, dt) * (next - previous);
      });
      seenAt = now;
      valid = true;
    },
    frame(pose, now) {
      const dt = shownAt < 0 ? 0 : now - shownAt;
      shownAt = now;
      if (now - seenAt > 250) valid = false;
      trust = trust < 0 ? (valid ? 1 : 0) : Math.min(1, Math.max(0, trust + ((valid ? 1 : -1) * dt) / BLEND_MS));
      const [ax, ay] = bodyAnchor(pose);
      const span = SPAN * pose.scale;
      const fallback: BodyFrame = { x: ax, y: ay + DROP * pose.scale, ux: 1, uy: 0, width: span, height: span };
      if (trust <= 0 || seenAt < 0) return fallback;
      const ahead = Math.min(LOOKAHEAD_S, Math.max(0, (now - seenAt) / 1000));
      const [lx, ly, rx, ry] = [0, 1, 2, 3].map((slot) => at(value, slot) + at(speed, slot) * ahead) as [number, number, number, number];
      const width = Math.max(1, Math.hypot(rx - lx, ry - ly));
      const k = trust;
      const ux = (1 - k) + (k * (rx - lx)) / width;
      const uy = (k * (ry - ly)) / width;
      const norm = Math.hypot(ux, uy) || 1;
      return {
        x: fallback.x + ((lx + rx) / 2 - fallback.x) * k,
        y: fallback.y + ((ly + ry) / 2 - fallback.y) * k,
        ux: ux / norm,
        uy: uy / norm,
        width: span + (width - span) * k,
        height: span + (Math.max(width, MIN_HEIGHT * pose.scale) - span) * k,
      };
    },
    trusted: () => trust >= 0.5,
    hands(now) {
      if (!valid || now - seenAt > 240 || (!hands[2] && !hands[8])) return null;
      const confidence = Math.min(1, (240 - now + seenAt) / 80);
      hands[5] = confidence;
      hands[11] = confidence;
      return hands;
    },
    reset() {
      valid = false;
      seenAt = -1;
      trust = -1;
      shownAt = -1;
    },
  };
}
