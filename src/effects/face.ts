import { TEMPLATE } from './template';

export const LANDMARKS = 478;

export interface Pose {
  scale: number;
  rotation: Float64Array;
  shift: Float64Array;
  points: Float32Array;
}

const RIGID = [
  10, 151, 9, 8, 168, 6, 197, 195, 5, 4, 1, 33, 133, 362, 263, 234, 454, 127, 356, 109, 338, 67, 297, 103, 332, 54, 284, 21, 251, 162, 389, 98, 327, 116,
  345,
];

const MIN_CUTOFF = 1.1;
const BETA = 3;
const DERIVATIVE_CUTOFF = 1.2;

const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;

const smoothing = (cutoff: number, dt: number): number => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

function topEigenvector(matrix: Float64Array): [number, number, number, number] {
  const a = Float64Array.from(matrix);
  const v = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  for (let sweep = 0; sweep < 16; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 4; q++) off += (a[p * 4 + q] ?? 0) ** 2;
    if (off < 1e-20) break;
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 4; q++) {
        const apq = a[p * 4 + q] ?? 0;
        if (Math.abs(apq) < 1e-15) continue;
        const theta = ((a[q * 4 + q] ?? 0) - (a[p * 4 + p] ?? 0)) / (2 * apq);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 4; k++) {
          const kp = a[k * 4 + p] ?? 0;
          const kq = a[k * 4 + q] ?? 0;
          a[k * 4 + p] = c * kp - s * kq;
          a[k * 4 + q] = s * kp + c * kq;
        }
        for (let k = 0; k < 4; k++) {
          const pk = a[p * 4 + k] ?? 0;
          const qk = a[q * 4 + k] ?? 0;
          a[p * 4 + k] = c * pk - s * qk;
          a[q * 4 + k] = s * pk + c * qk;
        }
        for (let k = 0; k < 4; k++) {
          const kp = v[k * 4 + p] ?? 0;
          const kq = v[k * 4 + q] ?? 0;
          v[k * 4 + p] = c * kp - s * kq;
          v[k * 4 + q] = s * kp + c * kq;
        }
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if ((a[i * 5] ?? 0) > (a[best * 5] ?? 0)) best = i;
  return [v[best] ?? 1, v[4 + best] ?? 0, v[8 + best] ?? 0, v[12 + best] ?? 0];
}

const RIGID_CENTER = [0, 1, 2].map((axis) => RIGID.reduce((sum, index) => sum + at(TEMPLATE, index * 3 + axis), 0) / RIGID.length);

function fitPose(points: Float32Array, pose: Pose): void {
  const [ax = 0, ay = 0, az = 0] = RIGID_CENTER;
  let bx = 0;
  let by = 0;
  let bz = 0;
  for (const index of RIGID) {
    bx += at(points, index * 3);
    by += at(points, index * 3 + 1);
    bz += at(points, index * 3 + 2);
  }
  bx /= RIGID.length;
  by /= RIGID.length;
  bz /= RIGID.length;
  let sxx = 0;
  let sxy = 0;
  let sxz = 0;
  let syx = 0;
  let syy = 0;
  let syz = 0;
  let szx = 0;
  let szy = 0;
  let szz = 0;
  let spread = 0;
  for (const index of RIGID) {
    const a0 = at(TEMPLATE, index * 3) - ax;
    const a1 = at(TEMPLATE, index * 3 + 1) - ay;
    const a2 = at(TEMPLATE, index * 3 + 2) - az;
    const b0 = at(points, index * 3) - bx;
    const b1 = at(points, index * 3 + 1) - by;
    const b2 = at(points, index * 3 + 2) - bz;
    sxx += a0 * b0;
    sxy += a0 * b1;
    sxz += a0 * b2;
    syx += a1 * b0;
    syy += a1 * b1;
    syz += a1 * b2;
    szx += a2 * b0;
    szy += a2 * b1;
    szz += a2 * b2;
    spread += a0 * a0 + a1 * a1 + a2 * a2;
  }
  const [w, x, y, z] = topEigenvector(
    new Float64Array([
      sxx + syy + szz,
      syz - szy,
      szx - sxz,
      sxy - syx,
      syz - szy,
      sxx - syy - szz,
      sxy + syx,
      szx + sxz,
      szx - sxz,
      sxy + syx,
      -sxx + syy - szz,
      syz + szy,
      sxy - syx,
      szx + sxz,
      syz + szy,
      -sxx - syy + szz,
    ]),
  );
  const r = pose.rotation;
  r.set([
    1 - 2 * (y * y + z * z),
    2 * (x * y - w * z),
    2 * (x * z + w * y),
    2 * (x * y + w * z),
    1 - 2 * (x * x + z * z),
    2 * (y * z - w * x),
    2 * (x * z - w * y),
    2 * (y * z + w * x),
    1 - 2 * (x * x + y * y),
  ]);
  const [r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0, r5 = 0, r6 = 0, r7 = 0, r8 = 0] = r;
  let dot = 0;
  for (const index of RIGID) {
    const a0 = at(TEMPLATE, index * 3) - ax;
    const a1 = at(TEMPLATE, index * 3 + 1) - ay;
    const a2 = at(TEMPLATE, index * 3 + 2) - az;
    dot +=
      (at(points, index * 3) - bx) * (r0 * a0 + r1 * a1 + r2 * a2) +
      (at(points, index * 3 + 1) - by) * (r3 * a0 + r4 * a1 + r5 * a2) +
      (at(points, index * 3 + 2) - bz) * (r6 * a0 + r7 * a1 + r8 * a2);
  }
  const scale = dot / Math.max(spread, 1e-9);
  pose.scale = scale;
  pose.shift.set([bx - scale * (r0 * ax + r1 * ay + r2 * az), by - scale * (r3 * ax + r4 * ay + r5 * az), bz - scale * (r6 * ax + r7 * ay + r8 * az)]);
}

export function project(pose: Pose, x: number, y: number, z: number, out: Float64Array, offset = 0): void {
  const r = pose.rotation;
  out[offset] = pose.scale * (at(r, 0) * x + at(r, 1) * y + at(r, 2) * z) + at(pose.shift, 0);
  out[offset + 1] = pose.scale * (at(r, 3) * x + at(r, 4) * y + at(r, 5) * z) + at(pose.shift, 1);
  out[offset + 2] = pose.scale * (at(r, 6) * x + at(r, 7) * y + at(r, 8) * z) + at(pose.shift, 2);
}

export interface FaceTracker {
  update: (marks: ArrayLike<{ x: number; y: number; z: number }>, width: number, height: number, at: number) => Pose | null;
  predict: (at: number) => Pose | null;
  reset: () => void;
}

const LOOKAHEAD_S = 0.08;

export function createFaceTracker(): FaceTracker {
  const pose: Pose = { scale: 1, rotation: new Float64Array(9), shift: new Float64Array(3), points: new Float32Array(LANDMARKS * 3) };
  const ahead: Pose = { scale: 1, rotation: new Float64Array(9), shift: new Float64Array(3), points: new Float32Array(LANDMARKS * 3) };
  const speed = new Float32Array(LANDMARKS * 3);
  let lastAt = -1;
  return {
    predict(at) {
      if (lastAt < 0) return null;
      const dt = Math.min(LOOKAHEAD_S, Math.max(0, (at - lastAt) / 1000));
      if (dt === 0) return pose;
      const points = pose.points;
      const next = ahead.points;
      for (let slot = 0; slot < next.length; slot++) next[slot] = (points[slot] ?? 0) + (speed[slot] ?? 0) * dt;
      fitPose(next, ahead);
      return ahead;
    },
    update(marks, width, height, at) {
      if (marks.length < LANDMARKS) return null;
      const points = pose.points;
      const dt = lastAt < 0 ? 0 : Math.min(0.25, Math.max(0.001, (at - lastAt) / 1000));
      const left = marks[33];
      const right = marks[263];
      const corners = left && right ? Math.hypot((left.x - right.x) * width, (left.y - right.y) * height) : 0;
      const unit = Math.max(1, corners / 1.32);
      const derivative = dt > 0 ? smoothing(DERIVATIVE_CUTOFF, dt) : 1;
      for (let index = 0; index < LANDMARKS; index++) {
        const mark = marks[index];
        if (!mark) continue;
        for (let axis = 0; axis < 3; axis++) {
          const slot = index * 3 + axis;
          const value = axis === 0 ? mark.x * width : axis === 1 ? mark.y * height : mark.z * width;
          if (dt === 0) {
            points[slot] = value;
            speed[slot] = 0;
            continue;
          }
          const previous = points[slot] ?? value;
          const velocity = (speed[slot] ?? 0) + derivative * ((value - previous) / dt - (speed[slot] ?? 0));
          speed[slot] = velocity;
          const alpha = smoothing(MIN_CUTOFF + (BETA * Math.abs(velocity)) / unit, dt);
          points[slot] = previous + alpha * (value - previous);
        }
      }
      lastAt = at;
      fitPose(points, pose);
      return pose;
    },
    reset() {
      lastAt = -1;
    },
  };
}
