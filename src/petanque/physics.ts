import { BOULE_R, HALF_X, HALF_Y, JACK_R, type Circle, type Point } from './rules';

export type Kind = 'jack' | 'roll' | 'half' | 'high' | 'shoot';
export const THROW_KINDS: readonly Kind[] = ['roll', 'half', 'high', 'shoot'];

export interface Aim {
  kind: Kind;
  yaw: number;
  dist: number;
}

export interface Launch {
  k: Kind;
  p: [number, number, number];
  v: [number, number, number];
}

export interface SimBody {
  id: number;
  jack: boolean;
  x: number;
  y: number;
}

export interface Track {
  id: number;
  from: number;
  pts: number[];
}

export type EventKind = 'land' | 'hit' | 'wood' | 'wall' | 'out';

export interface SimEvent {
  f: number;
  k: EventKind;
  id: number;
  s: number;
  x: number;
  y: number;
}

export interface Final {
  id: number;
  x: number;
  y: number;
  dead: boolean;
}

export interface SimResult {
  frames: number;
  tracks: Track[];
  events: SimEvent[];
  final: Final[];
  outAt: Point | null;
}

const G = 9.81;
const STEP = 1 / 480;
const SAMPLE = 16;
export const FPS = 30;
export const WALL_X = 9.2;
export const WALL_Y = 3.4;
const MAX_STEPS = 480 * 14;
const BOULE_M = 0.7;
const JACK_M = 0.018;
const REST_SPEED = 0.025;
const RELEASE_AHEAD = 0.3;

interface KindInfo {
  angle: number;
  height: number;
}

const KINDS: Record<Kind, KindInfo> = {
  jack: { angle: 0.6, height: 0.75 },
  roll: { angle: 0.1, height: 0.32 },
  half: { angle: 0.72, height: 0.72 },
  high: { angle: 1.1, height: 1.0 },
  shoot: { angle: 0.4, height: 1.15 },
};

interface Grip {
  restitution: number;
  roll: number;
  plough: number;
  slide: number;
  wobble: number;
}

const BOULE_GRIP: Grip = { restitution: 0.16, roll: 1.15, plough: 0.06, slide: 5.5, wobble: 0.012 };
const JACK_GRIP: Grip = { restitution: 0.26, roll: 1.7, plough: 0.16, slide: 4.2, wobble: 0.025 };

type Mode = 0 | 1 | 2 | 3;
const AIR: Mode = 0;
const ROLL: Mode = 1;
const SLIDE: Mode = 2;
const REST: Mode = 3;

interface State {
  id: number;
  r: number;
  m: number;
  grip: Grip;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  mode: Mode;
  slideTo: number;
  dead: boolean;
  moved: boolean;
  from: number;
  pts: number[];
  outAt: Point | null;
}

export function rng(seed: number): () => number {
  let state = seed >>> 0 || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function body(id: number, jack: boolean, x: number, y: number): State {
  const r = jack ? JACK_R : BOULE_R;
  return {
    id,
    r,
    m: jack ? JACK_M : BOULE_M,
    grip: jack ? JACK_GRIP : BOULE_GRIP,
    x,
    y,
    z: r,
    vx: 0,
    vy: 0,
    vz: 0,
    mode: REST,
    slideTo: 0,
    dead: false,
    moved: false,
    from: 0,
    pts: [],
    outAt: null,
  };
}

const mm = (value: number): number => Math.round(value * 1000);

function ballistic(kind: Kind, reach: number, r: number): number {
  const { angle, height } = KINDS[kind];
  const cos = Math.cos(angle);
  const tan = Math.tan(angle);
  const drop = height - r + reach * tan;
  return Math.sqrt((G * reach * reach) / (2 * cos * cos * Math.max(0.05, drop)));
}

function launchFrom(kind: Kind, yaw: number, origin: Point, speed: number, r: number): Launch {
  const { angle, height } = KINDS[kind];
  const cx = Math.cos(yaw);
  const cy = Math.sin(yaw);
  const flat = speed * Math.cos(angle);
  return {
    k: kind,
    p: [origin.x + cx * RELEASE_AHEAD, origin.y + cy * RELEASE_AHEAD, Math.max(r, height)],
    v: [cx * flat, cy * flat, speed * Math.sin(angle)],
  };
}

const speedTables = new Map<Kind, Map<number, number>>();

function nominalStop(kind: Kind, speed: number): number {
  const r = kind === 'jack' ? JACK_R : BOULE_R;
  const launch = launchFrom(kind, 0, { x: 0, y: 0 }, speed, r);
  const result = simulate([], launch, 0, 1, { noise: false, walls: false, sample: false });
  return result.final[0]?.x ?? 0;
}

function stopSpeed(kind: Kind, dist: number): number {
  const table = speedTables.get(kind) ?? new Map<number, number>();
  speedTables.set(kind, table);
  const key = Math.round(Math.max(0.6, Math.min(18, dist)) * 50);
  const known = table.get(key);
  if (known !== undefined) return known;
  const target = key / 50;
  let low = 0.2;
  let high = 16;
  for (let index = 0; index < 24; index++) {
    const mid = (low + high) / 2;
    if (nominalStop(kind, mid) < target) low = mid;
    else high = mid;
  }
  const speed = (low + high) / 2;
  table.set(key, speed);
  return speed;
}

export function launchFor(aim: Aim, circle: Circle): Launch {
  const r = aim.kind === 'jack' ? JACK_R : BOULE_R;
  const dist = Math.max(0.6, Math.min(18, aim.dist));
  const speed = aim.kind === 'shoot' ? ballistic('shoot', Math.max(0.3, dist - RELEASE_AHEAD), r) : stopSpeed(aim.kind, dist);
  return launchFrom(aim.kind, aim.yaw, circle, speed, r);
}

export interface Preview {
  pts: [number, number, number][];
  land: Point;
  stop: Point;
}

export function previewOf(aim: Aim, circle: Circle): Preview {
  const launch = launchFor(aim, circle);
  const result = simulate([], launch, 0, 1, { noise: false, walls: true });
  const pts: [number, number, number][] = [];
  const raw = result.tracks[0]?.pts ?? [];
  for (let index = 0; index + 2 < raw.length; index += 3) pts.push([(raw[index] ?? 0) / 1000, (raw[index + 1] ?? 0) / 1000, (raw[index + 2] ?? 0) / 1000]);
  const landing = result.events.find((event) => event.k === 'land');
  const end = result.final[0];
  return {
    pts,
    land: landing ? { x: landing.x / 1000, y: landing.y / 1000 } : { x: end?.x ?? 0, y: end?.y ?? 0 },
    stop: { x: end?.x ?? 0, y: end?.y ?? 0 },
  };
}

export function aimAt(point: Point, circle: Circle, kind: Kind): Aim {
  return { kind, yaw: Math.atan2(point.y - circle.y, point.x - circle.x), dist: Math.hypot(point.x - circle.x, point.y - circle.y) };
}

interface SimOptions {
  noise?: boolean;
  walls?: boolean;
  sample?: boolean;
}

export function simulate(bodies: readonly SimBody[], launch: Launch, seed: number, thrownId: number, options: SimOptions = {}): SimResult {
  const noise = options.noise !== false;
  const walls = options.walls !== false;
  const sample = options.sample !== false;
  const random = rng(seed);
  const jitter = (): number => (noise ? random() + random() - 1 : 0);
  const states: State[] = bodies.map((item) => body(item.id, item.jack, item.x, item.y));
  const thrown = body(thrownId, launch.k === 'jack', launch.p[0], launch.p[1]);
  thrown.z = launch.p[2];
  thrown.vx = launch.v[0];
  thrown.vy = launch.v[1];
  thrown.vz = launch.v[2];
  thrown.mode = AIR;
  thrown.moved = true;
  states.push(thrown);
  const events: SimEvent[] = [];
  const count = states.length;
  let frame = 0;
  let step = 0;
  const record = (state: State): void => {
    const index = frame - state.from;
    let have = state.pts.length / 3;
    if (have > index) return;
    const size = state.pts.length;
    const lx = size >= 3 ? (state.pts[size - 3] ?? 0) : mm(state.x);
    const ly = size >= 3 ? (state.pts[size - 2] ?? 0) : mm(state.y);
    const lz = size >= 3 ? (state.pts[size - 1] ?? 0) : mm(state.z);
    for (; have < index; have++) state.pts.push(lx, ly, lz);
    state.pts.push(mm(state.x), mm(state.y), mm(state.z));
  };
  const wake = (state: State): void => {
    if (state.moved) return;
    state.moved = true;
    state.from = frame;
    if (sample) record(state);
  };
  const emit = (k: EventKind, state: State, strength: number): void => {
    if (!sample) return;
    events.push({ f: frame, k, id: state.id, s: Math.round(Math.min(20, strength) * 100), x: mm(state.x), y: mm(state.y) });
  };
  if (sample) record(thrown);

  for (; step < MAX_STEPS; step++) {
    let active = 0;
    for (let index = 0; index < count; index++) {
      const state = states[index];
      if (!state || state.mode === REST) continue;
      active++;
      if (state.mode === AIR) {
        state.vz -= G * STEP;
        state.x += state.vx * STEP;
        state.y += state.vy * STEP;
        state.z += state.vz * STEP;
        if (state.z <= state.r && state.vz < 0) {
          state.z = state.r;
          const vn = -state.vz;
          const vh = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
          const steep = vn / (vn + vh + 1e-9);
          let t = (steep - 0.18) / 0.62;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          let loss = t * (0.75 + 0.25 * t);
          loss = loss * (0.95 + 0.05 * jitter());
          loss = loss > 1 ? 1 : loss;
          const keep = 1 - loss;
          state.vx *= keep;
          state.vy *= keep;
          if (noise && vh > 0.05) {
            const turn = jitter() * 0.03 * (0.3 + loss);
            const nx = state.vx - state.vy * turn;
            const ny = state.vy + state.vx * turn;
            state.vx = nx;
            state.vy = ny;
          }
          const bounce = vn * state.grip.restitution * (1 + 0.08 * jitter());
          if (!state.dead && (Math.abs(state.x) > HALF_X + state.r || Math.abs(state.y) > HALF_Y + state.r)) {
            state.dead = true;
            state.outAt = { x: state.x, y: state.y };
            emit('out', state, 0);
          }
          emit('land', state, vn);
          if (bounce > 0.35) {
            state.vz = bounce;
          } else {
            state.vz = 0;
            state.mode = ROLL;
          }
        }
      } else {
        const speed = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
        if (speed < REST_SPEED) {
          state.vx = 0;
          state.vy = 0;
          state.vz = 0;
          state.z = state.r;
          state.mode = REST;
          continue;
        }
        const grip = state.grip;
        let decel = grip.roll + grip.plough * speed * speed;
        if (state.mode === SLIDE) {
          decel = grip.slide;
          if (speed <= state.slideTo) state.mode = ROLL;
        }
        decel *= 1 + 0.1 * jitter();
        let next = speed - decel * STEP;
        if (next < 0) next = 0;
        const scale = next / speed;
        state.vx *= scale;
        state.vy *= scale;
        if (noise && next > 0) {
          const travel = next * STEP;
          const turn = jitter() * grip.wobble * Math.sqrt(travel) * (1 + 0.6 / (next + 0.4));
          const nx = state.vx - state.vy * turn;
          const ny = state.vy + state.vx * turn;
          state.vx = nx;
          state.vy = ny;
        }
        state.x += state.vx * STEP;
        state.y += state.vy * STEP;
        state.z = state.r;
        if (!state.dead && (Math.abs(state.x) > HALF_X + state.r || Math.abs(state.y) > HALF_Y + state.r)) {
          state.dead = true;
          state.outAt = { x: state.x, y: state.y };
          emit('out', state, 0);
        }
      }
      if (walls) {
        if (state.x > WALL_X - state.r && state.vx > 0) {
          state.x = WALL_X - state.r;
          emit('wall', state, state.vx);
          state.vx = -state.vx * 0.3;
          state.vy *= 0.7;
        } else if (state.x < -WALL_X + state.r && state.vx < 0) {
          state.x = -WALL_X + state.r;
          emit('wall', state, -state.vx);
          state.vx = -state.vx * 0.3;
          state.vy *= 0.7;
        }
        if (state.y > WALL_Y - state.r && state.vy > 0) {
          state.y = WALL_Y - state.r;
          emit('wall', state, state.vy);
          state.vy = -state.vy * 0.3;
          state.vx *= 0.7;
        } else if (state.y < -WALL_Y + state.r && state.vy < 0) {
          state.y = -WALL_Y + state.r;
          emit('wall', state, -state.vy);
          state.vy = -state.vy * 0.3;
          state.vx *= 0.7;
        }
      }
    }

    for (let i = 0; i < count; i++) {
      const a = states[i];
      if (!a) continue;
      for (let j = i + 1; j < count; j++) {
        const b = states[j];
        if (!b || (a.mode === REST && b.mode === REST)) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const reach = a.r + b.r;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= reach * reach || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const nz = dz / d;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
        const overlap = reach - d;
        const ia = 1 / a.m;
        const ib = 1 / b.m;
        const share = overlap / (ia + ib);
        a.x -= nx * share * ia;
        a.y -= ny * share * ia;
        b.x += nx * share * ib;
        b.y += ny * share * ib;
        if (rel >= 0) continue;
        const steel = !(a.grip === JACK_GRIP || b.grip === JACK_GRIP);
        const restitution = steel ? 0.72 : 0.56;
        const impulse = (-(1 + restitution) * rel) / (ia + ib);
        wake(a);
        wake(b);
        a.vx -= impulse * nx * ia;
        a.vy -= impulse * ny * ia;
        a.vz -= impulse * nz * ia;
        b.vx += impulse * nx * ib;
        b.vy += impulse * ny * ib;
        b.vz += impulse * nz * ib;
        for (const item of [a, b]) {
          if (item.mode === AIR) continue;
          if (item.vz > 0.6) {
            item.mode = AIR;
          } else {
            item.vz = 0;
            item.vx *= 0.78;
            item.vy *= 0.78;
            const flat = Math.sqrt(item.vx * item.vx + item.vy * item.vy);
            item.mode = flat > 0.4 ? SLIDE : ROLL;
            item.slideTo = flat * 0.6;
          }
        }
        emit(steel ? 'hit' : 'wood', a.grip === JACK_GRIP ? a : b, -rel);
      }
    }

    if ((step + 1) % SAMPLE === 0) {
      frame++;
      if (sample) {
        for (const state of states) {
          if (!state.moved) continue;
          const size = state.pts.length;
          const same = state.pts[size - 3] === mm(state.x) && state.pts[size - 2] === mm(state.y) && state.pts[size - 1] === mm(state.z);
          if (state.mode !== REST || !same) record(state);
        }
      }
    }
    if (active === 0) break;
  }

  const tracks: Track[] = [];
  const final: Final[] = [];
  let outAt: Point | null = null;
  for (const state of states) {
    if (state.moved && sample) tracks.push({ id: state.id, from: state.from, pts: state.pts });
    final.push({ id: state.id, x: mm(state.x) / 1000, y: mm(state.y) / 1000, dead: state.dead });
    if (state.grip === JACK_GRIP && state.outAt) outAt = { x: mm(state.outAt.x) / 1000, y: mm(state.outAt.y) / 1000 };
  }
  return { frames: frame + 1, tracks, events, final, outAt };
}

export function durationMs(result: { frames: number }): number {
  return Math.round((result.frames * 1000) / FPS);
}
