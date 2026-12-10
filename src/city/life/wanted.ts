import { Vector3 } from 'three';
import { createStore, type Store } from '../core/store';
import type { CrimeKind, GameContext, Vec3 } from '../core/types';
import type { LifeWorld, Ped } from './model';

const THRESHOLDS = [1, 4, 9, 16, 26];
const EVADE_SECONDS = [0, 11, 16, 23, 30, 38];
const FIRST_SIGHTING_GRACE_MS = 15000;
const SEE_RANGE = 55;
const CLOSE_RANGE = 13;
const BUST_RANGE = 1.6;
const BUST_HOLD_MS = 1700;
const WITNESS_RANGE = 34;

interface CrimeRule {
  heat: number;
  min: number;
  witnessed: boolean;
}

const RULES: Record<CrimeKind, CrimeRule> = {
  gunfire: { heat: 1, min: 1, witnessed: true },
  assault: { heat: 1.5, min: 1, witnessed: true },
  murder: { heat: 3, min: 2, witnessed: true },
  carjack: { heat: 1.2, min: 1, witnessed: true },
  vehicle: { heat: 2, min: 1, witnessed: true },
  explosion: { heat: 4, min: 2, witnessed: false },
  cop: { heat: 4, min: 2, witnessed: false },
  robbery: { heat: 2, min: 1, witnessed: false },
  heist: { heat: 9, min: 3, witnessed: false },
};

export interface WantedView {
  level: number;
  evading: boolean;
  progress: number;
  spotted: boolean;
}

export interface Wanted {
  readonly level: number;
  store: Store<WantedView>;
  crime: (kind: CrimeKind, at: Vec3, extraMin?: number, reported?: boolean) => void;
  clear: (reason: 'evaded' | 'busted' | 'down' | 'reset') => void;
  update: (dt: number) => void;
  set: (level: number) => void;
}

export function createWanted(ctx: GameContext, world: LifeWorld, fromAir: (x: number, y: number, z: number) => boolean): Wanted {
  let level = 0;
  let heat = 0;
  let seenAt = 0;
  let spotted = false;
  let checkAt = 0;
  let viewAt = 0;
  let bustSince = 0;
  let lastGunfire = 0;
  const store = createStore<WantedView>({ level: 0, evading: false, progress: 0, spotted: false });
  const origin = new Vector3();
  const direction = new Vector3();

  const starsFor = (value: number): number => THRESHOLDS.filter((threshold) => value >= threshold).length;

  const witnessed = (at: Vec3): boolean => {
    for (const ped of world.peds.values()) {
      if (!ped.alive) continue;
      const range = ped.police ? SEE_RANGE : WITNESS_RANGE;
      if (Math.abs(ped.x - at.x) < range && Math.abs(ped.z - at.z) < range && Math.hypot(ped.x - at.x, ped.z - at.z) < range) return true;
    }
    for (const car of world.cars.values()) {
      if (!car.driver) continue;
      if (Math.hypot(car.vehicle.x - at.x, car.vehicle.z - at.z) < WITNESS_RANGE) return true;
    }
    return false;
  };

  const publish = (): void => {
    const extras = ctx.player.extras;
    if (level > 0) extras.wanted = level;
    else delete extras.wanted;
    const evading = level > 0 && ctx.clock.now - seenAt > 1500;
    if (evading) extras.hide = 1;
    else delete extras.hide;
  };

  const raise = (next: number): void => {
    const clamped = Math.max(0, Math.min(5, next));
    if (clamped === level) return;
    if (level === 0 && clamped > 0) {
      seenAt = ctx.clock.now;
      spotted = false;
    }
    if (clamped > level) seenAt = ctx.clock.now;
    level = clamped;
    publish();
  };

  const crime = (kind: CrimeKind, at: Vec3, extraMin = 0, reported = false): void => {
    if (!ctx.player.alive()) return;
    const rule = RULES[kind];
    if (rule.witnessed && !reported && !witnessed(at)) return;
    if (kind === 'gunfire') {
      if (ctx.clock.now - lastGunfire < 2500) return;
      lastGunfire = ctx.clock.now;
    }
    heat += rule.heat;
    raise(Math.max(level, starsFor(heat), rule.min, extraMin));
    seenAt = ctx.clock.now;
    ctx.events.emit('crime', { kind, at: { x: at.x, y: at.y, z: at.z }, by: ctx.me().id });
  };

  const clear = (reason: 'evaded' | 'busted' | 'down' | 'reset'): void => {
    if (level === 0 && heat === 0) return;
    const was = level;
    level = 0;
    heat = 0;
    spotted = false;
    bustSince = 0;
    publish();
    if (reason === 'evaded' && was > 0) ctx.hud.toast('You lost the police', { tone: 'good', ms: 2600 });
  };

  const seesMe = (ped: Ped, x: number, y: number, z: number): boolean => {
    origin.set(ped.x, ped.y + 1.3, ped.z);
    direction.set(x - ped.x, y + 0.9 - origin.y, z - ped.z);
    const distance = direction.length();
    if (distance < 1) return true;
    direction.divideScalar(distance);
    const hit = ctx.world.raycast(origin, direction, distance, { vehicles: true, ignore: ctx.me().id });
    return !hit || hit.distance > distance - 1.2;
  };

  const look = (): boolean => {
    const state = ctx.player.state;
    const car = ctx.vehicles.mine();
    const x = car ? car.x : state.x;
    const z = car ? car.z : state.z;
    let raycasts = 0;
    for (const ped of world.peds.values()) {
      if (!ped.police || !ped.alive) continue;
      const distance = Math.hypot(ped.x - x, ped.z - z);
      if (distance < CLOSE_RANGE && Math.abs(ped.y - state.y) < 4) return true;
      if (distance > SEE_RANGE || raycasts >= 3) continue;
      raycasts += 1;
      if (seesMe(ped, x, state.y, z)) return true;
    }
    if (level >= 3 && fromAir(x, state.y, z)) return true;
    for (const lifeCar of world.cars.values()) {
      if (lifeCar.role !== 'police' || !lifeCar.driver) continue;
      const vehicle = lifeCar.vehicle;
      const distance = Math.hypot(vehicle.x - x, vehicle.z - z);
      if (distance < CLOSE_RANGE + 4 && Math.abs(vehicle.y - state.y) < 4) return true;
      if (distance > SEE_RANGE - 10 || raycasts >= 4) continue;
      raycasts += 1;
      origin.set(vehicle.x, vehicle.y + 1.5, vehicle.z);
      direction.set(x - vehicle.x, state.y + 0.9 - origin.y, z - vehicle.z);
      const span = direction.length();
      direction.divideScalar(Math.max(1e-3, span));
      const hit = ctx.world.raycast(origin, direction, span, { vehicles: false });
      if (!hit || hit.distance > span - 1.2) return true;
    }
    return false;
  };

  const busted = (now: number): void => {
    const state = ctx.player.state;
    if (level === 0 || state.car >= 0 || ctx.weapons.isAiming() || Math.hypot(state.vx, state.vz) > 2.2) {
      bustSince = 0;
      return;
    }
    let near = false;
    for (const ped of world.peds.values()) {
      if (
        ped.police &&
        ped.alive &&
        ped.mode !== 'aim' &&
        Math.abs(ped.y - state.y) < 1.5 &&
        Math.hypot(ped.x - state.x, ped.z - state.z) < BUST_RANGE
      )
        near = true;
    }
    if (!near) {
      bustSince = 0;
      return;
    }
    if (bustSince === 0) bustSince = now;
    if (now - bustSince < BUST_HOLD_MS) return;
    const fine = Math.min(ctx.economy.cash, 100 * level);
    if (fine > 0) ctx.economy.spend(fine, 'Police fine');
    clear('busted');
    ctx.hud.toast(fine > 0 ? `Busted. You paid a $${fine} fine` : 'Busted. The police let you go', { tone: 'bad', ms: 3400 });
    ctx.audio.play('ui');
  };

  return {
    get level() {
      return level;
    },
    store,
    crime,
    clear,
    set: (next) => {
      heat = THRESHOLDS[Math.max(0, Math.min(5, next)) - 1] ?? 0;
      raise(next);
      if (next === 0) clear('reset');
    },
    update: () => {
      const now = ctx.clock.now;
      if (level > 0 && now > checkAt) {
        checkAt = now + 260;
        if (look()) {
          seenAt = now;
          spotted = true;
        }
        const limit = EVADE_SECONDS[level] ?? 20;
        const allowed = limit * 1000 + (spotted ? 0 : FIRST_SIGHTING_GRACE_MS);
        if (now - seenAt > allowed) clear('evaded');
        publish();
      }
      if (level > 0) busted(now);
      if (now > viewAt) {
        viewAt = now + 120;
        const limit = (EVADE_SECONDS[level] ?? 20) * 1000 + (spotted ? 0 : FIRST_SIGHTING_GRACE_MS);
        const hidden = level > 0 && now - seenAt > 1500;
        const progress = hidden ? Math.min(1, (now - seenAt) / limit) : 0;
        const view = store.get();
        if (view.level !== level || view.evading !== hidden || Math.abs(view.progress - progress) > 0.01 || view.spotted !== spotted)
          store.set({ level, evading: hidden, progress, spotted });
      }
    },
  };
}
