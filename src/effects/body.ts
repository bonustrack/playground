import type { Pose } from './face';
import { bodyAnchor, type BodyFrame } from './mesh';

const MIN_CUTOFF = 0.8;
const BETA = 2;
const DERIVATIVE_CUTOFF = 1.2;
const LOOKAHEAD_S = 0.1;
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
  reset: () => void;
}

export function createShoulders(): Shoulders {
  const value = new Float64Array(4);
  const speed = new Float64Array(4);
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
    reset() {
      valid = false;
      seenAt = -1;
      trust = -1;
      shownAt = -1;
    },
  };
}
