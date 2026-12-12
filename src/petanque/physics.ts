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
  ticks: number[];
  pts: number[];
}

export type EventKind = 'land' | 'hit' | 'wood' | 'wall' | 'out';

export interface SimEvent {
  k: EventKind;
  tick: number;
  id: number;
  s: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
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
export const HZ = 480;
const STEP = 1 / HZ;
const SAMPLE = 16;
export const FPS = HZ / SAMPLE;
export const WALL_X = 9.2;
export const WALL_Y = 3.4;
const MAX_STEPS = HZ * 14;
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
  half: { angle: 0.57, height: 0.72 },
  high: { angle: 1.1, height: 1.0 },
  shoot: { angle: 0.4, height: 1.15 },
};

interface Grip {
  roll: number;
  plough: number;
  slide: number;
  wobble: number;
}

const BOULE_GRIP: Grip = { roll: 1.15, plough: 0.06, slide: 5.5, wobble: 0.012 };
const JACK_GRIP: Grip = { roll: 1.7, plough: 0.16, slide: 4.2, wobble: 0.025 };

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
  ticks: number[];
  pts: number[];
  pinned: number;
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
    ticks: [],
    pts: [],
    pinned: -1,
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

const terrainRandom = rng(4039);
const terrain = Float32Array.from({ length: 256 * 256 }, () => terrainRandom() * 2 - 1);

export function gravel(x: number, y: number, scale = 0.075): number {
  const u = x / scale;
  const v = y / scale;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = i & 255;
  const b = (i + 1) & 255;
  const c = (j & 255) << 8;
  const d = ((j + 1) & 255) << 8;
  const tx = u - i;
  const top = (terrain[c + a] ?? 0) * (1 - tx) + (terrain[c + b] ?? 0) * tx;
  const bottom = (terrain[d + a] ?? 0) * (1 - tx) + (terrain[d + b] ?? 0) * tx;
  return top + (bottom - top) * (v - j);
}

function rebound(vn: number, vh: number, jack: boolean, firmness: number, variation: number): { keep: number; bounce: number } {
  const steep = vn / (vn + vh + 1e-9);
  const t = Math.max(0, Math.min(1, (steep - 0.18) / 0.62));
  const loss = t * (0.75 + 0.25 * t) * (0.95 + 0.1 * t * t + 0.04 * variation - 0.025 * firmness);
  const restitution = jack ? 0.26 : Math.max(0.065, 0.19 - 0.06 * t - 0.006 * vn);
  const bounce = vn * restitution * (1 + 0.08 * firmness);
  return { keep: Math.max(0, 1 - loss), bounce: bounce * bounce > 2 * G * 0.004 ? bounce : 0 };
}

function nominalStop(kind: Kind, speed: number): number {
  const jack = kind === 'jack';
  const { angle, height } = KINDS[kind];
  const { roll, plough } = jack ? JACK_GRIP : BOULE_GRIP;
  let flat = speed * Math.cos(angle);
  const up = speed * Math.sin(angle);
  let down = Math.sqrt(up * up + 2 * G * (height - (jack ? JACK_R : BOULE_R)));
  let distance = RELEASE_AHEAD + (flat * (up + down)) / G;
  while (down > 0) {
    const { keep, bounce } = rebound(down, flat, jack, 0, 0);
    flat *= keep;
    distance += (flat * 2 * bounce) / G;
    down = bounce;
  }
  return distance + Math.log1p((plough * flat * flat) / roll) / (2 * plough);
}

const speedTables = new Map<Kind, Float64Array>();
const SPEED_STEP = 0.05;

function stopSpeed(kind: Kind, dist: number): number {
  let table = speedTables.get(kind);
  if (!table) {
    table = Float64Array.from({ length: 321 }, (_, index) => nominalStop(kind, index * SPEED_STEP));
    speedTables.set(kind, table);
  }
  let low = 0;
  let high = table.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if ((table[mid] ?? 0) < dist) low = mid;
    else high = mid;
  }
  const start = table[low] ?? 0;
  const end = table[high] ?? dist;
  return (low + Math.min(1, (dist - start) / Math.max(1e-6, end - start))) * SPEED_STEP;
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
  const contacts = sample && count > 1 ? new Uint16Array(count * count) : null;
  let tick = 0;
  const record = (state: State): void => {
    if (!sample) return;
    const x = mm(state.x);
    const y = mm(state.y);
    const z = mm(state.z);
    const last = state.ticks.length - 1;
    const size = state.pts.length;
    if (state.ticks[last] === tick) {
      state.pts.length -= 3;
      for (let index = events.length - 1; index >= 0 && events[index]?.tick === tick; index--) {
        const event = events[index];
        if (event?.id !== state.id) continue;
        event.x = x;
        event.y = y;
        event.z = z;
      }
    } else if (last > 0 && state.pts[size - 3] === x && state.pts[size - 2] === y && state.pts[size - 1] === z && state.pts[size - 6] === x && state.pts[size - 5] === y && state.pts[size - 4] === z && state.ticks[last] !== state.pinned) {
      state.ticks[last] = tick;
      return;
    } else state.ticks.push(tick);
    state.pts.push(x, y, z);
  };
  const emit = (k: EventKind, state: State, strength: number): void => {
    if (!sample) return;
    record(state);
    state.pinned = tick;
    events.push({ k, tick, id: state.id, s: Math.round(Math.min(20, strength) * 100), x: mm(state.x), y: mm(state.y), z: mm(state.z), vx: mm(state.vx), vy: mm(state.vy) });
  };
  record(thrown);

  while (tick < MAX_STEPS) {
    tick++;
    let active = 0;
    for (let index = 0; index < count; index++) {
      const state = states[index];
      if (!state || state.mode === REST) continue;
      active++;
      if (state.mode === AIR) {
        const down = G * STEP - state.vz;
        const landing = state.z + (state.vz - down) * STEP * 0.5 <= state.r && down > 0;
        const vn = landing ? Math.sqrt(state.vz * state.vz + 2 * G * Math.max(0, state.z - state.r)) : down;
        const dt = landing ? (state.vz + vn) / G : STEP;
        state.x += state.vx * dt;
        state.y += state.vy * dt;
        state.z += (state.vz - vn) * dt * 0.5;
        state.vz = -vn;
        if (landing) {
          state.z = state.r;
          const vh = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
          const firmness = gravel(state.x, state.y);
          const { keep, bounce } = rebound(vn, vh, state.grip === JACK_GRIP, firmness, jitter());
          if (!state.dead && (Math.abs(state.x) > HALF_X + state.r || Math.abs(state.y) > HALF_Y + state.r)) {
            state.dead = true;
            state.outAt = { x: state.x, y: state.y };
            emit('out', state, 0);
          }
          emit('land', state, vn);
          const turn = jitter() * 0.03 * (1.3 - keep);
          const vx = state.vx;
          state.vx = (vx - state.vy * turn) * keep;
          state.vy = (state.vy + vx * turn) * keep;
          const remaining = STEP - dt;
          state.x += state.vx * remaining;
          state.y += state.vy * remaining;
          if (bounce > 0) {
            state.z += (bounce - G * remaining * 0.5) * remaining;
            state.vz = bounce - G * remaining;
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
          record(state);
          continue;
        }
        const grip = state.grip;
        let decel = grip.roll + grip.plough * speed * speed;
        if (state.mode === SLIDE) {
          decel = grip.slide;
          if (speed <= state.slideTo) state.mode = ROLL;
        }
        const grit = gravel(state.x, state.y);
        const patch = gravel(state.x, state.y, 0.68);
        decel *= 1 + 0.08 * patch + 0.07 * grit;
        if (speed < 0.25) decel *= 1 + (1 - speed / 0.25) * (0.5 - 0.4 * grit);
        let next = speed - decel * STEP;
        if (next < 0) next = 0;
        const scale = next / speed;
        state.vx *= scale;
        state.vy *= scale;
        if (next > 0) {
          const travel = next * STEP;
          const turn = grip.wobble * (2 * grit * travel + 0.6 * jitter() * Math.sqrt(travel)) * Math.min(1, next / 0.25);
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
        a.moved = true;
        b.moved = true;
        if (contacts) {
          const pair = i * count + j;
          const last = contacts[pair] ?? 0;
          if (!last || tick - last > SAMPLE || -rel > 0.5) {
            const incoming = a.vx * a.vx + a.vy * a.vy > b.vx * b.vx + b.vy * b.vy ? a : b;
            emit(steel ? 'hit' : 'wood', incoming, -rel);
            record(incoming === a ? b : a);
          }
          contacts[pair] = tick;
        }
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
      }
    }

    if (active === 0) break;
    if (sample && tick % SAMPLE === 0) {
      for (const state of states) if (state.mode !== REST && state.ticks.at(-1) !== tick) record(state);
    }
  }

  const tracks: Track[] = [];
  const final: Final[] = [];
  let outAt: Point | null = null;
  for (const state of states) {
    if (state.moved && sample) {
      if (state.pts.at(-3) !== mm(state.x) || state.pts.at(-2) !== mm(state.y) || state.pts.at(-1) !== mm(state.z)) record(state);
      tracks.push({ id: state.id, ticks: state.ticks, pts: state.pts });
    }
    final.push({ id: state.id, x: mm(state.x) / 1000, y: mm(state.y) / 1000, dead: state.dead });
    if (state.grip === JACK_GRIP && state.outAt) outAt = { x: mm(state.outAt.x) / 1000, y: mm(state.outAt.y) / 1000 };
  }
  return { frames: Math.ceil(tick / SAMPLE), tracks, events, final, outAt };
}

export function durationMs(result: { frames: number }): number {
  return Math.round((result.frames * 1000) / FPS);
}
