import {
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  SphereGeometry,
  Vector3,
  type Texture,
} from 'three';
import { angleDelta, clamp, raySphere, round } from '../core/math';
import type {
  Avatar,
  DamageSource,
  GameContext,
  HitSphere,
  HoldPose,
  RayHit,
  System,
  SystemFactory,
  TouchButton,
  Vec3,
  Vehicle,
  WeaponsService,
} from '../core/types';
import { isCityWeapon, type CityHitBy, type CityHitPart, type CityShot, type CityWeapon } from '../packets';
import { keep, keepGeometry } from '../render/geometry';
import { createArsenal } from './arsenal';
import { createDrops, type Drops } from './drops';
import { createWeaponEffects, type WeaponEffects } from './effects';
import { createWeaponHud, weaponHudComponents, wheelIndexAt, type CrosshairStyle, type WeaponHud, type WeaponUiApi } from './hud';
import { buildWeaponModels, holdWeapons, type HeldWeapons, type WeaponModels } from './models';
import { cm, isRocketEvent, isThrowEvent, isVolleyEvent, type RocketEvent, type ThrowEvent, type VolleyEvent } from './net';
import { buildPickups, type PickupKind, type Pickups } from './pickups';
import { createProjectiles, type Projectiles } from './projectiles';
import { DAMAGE_CAP, falloffAt, hasMagazine, partFactor, SCOPE_ZOOMS, SLOT_ORDER, specOf, WEAPONS, type WeaponSpec } from './specs';

const FIRE_BUFFER_MS = 250;
const PITCH_MIN = -0.85;
const PITCH_MAX = 0.75;
const WHEEL_HOLD_MS = 180;
const ARC_POINTS = 44;
const HEAD_CORE = 0.72;
const GLASS_FACTOR = 0.85;
const RECOIL_PATTERN = [0.2, 0.45, 0.6, 0.35, -0.15, -0.5, -0.7, -0.4, 0.1, 0.55, 0.75, 0.3, -0.35, -0.65, -0.3, 0.2];
const ASSET_TIMEOUT_MS = 9000;
const DRIVE_BY: readonly CityWeapon[] = ['pistol', 'smg'];
const VERBS: Partial<Record<CityHitBy, string>> = {
  pistol: 'shot',
  rifle: 'gunned down',
  smg: 'gunned down',
  shotgun: 'blasted',
  sniper: 'sniped',
  grenade: 'blew up',
  rocket: 'blew up',
  explosion: 'blew up',
  bat: 'clubbed',
  fists: 'punched out',
  car: 'ran over',
};

interface ShotTrace {
  hit: RayHit | null;
  end: Vector3;
  distance: number;
  part: CityHitPart | null;
  target: string | null;
}

interface PendingCycle {
  at: number;
  weapon: CityWeapon;
  shell: boolean;
  shooter: string | null;
}

interface Toss {
  car: Vehicle;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  roll: number;
}

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((resolve) => window.setTimeout(() => resolve(fallback), ASSET_TIMEOUT_MS))]);
}

export function createWeaponsSystem(): System {
  let ctx: GameContext;
  let models: WeaponModels | null = null;
  let effects: WeaponEffects | null = null;
  let projectiles: Projectiles | null = null;
  let pickups: Pickups | null = null;
  let drops: Drops | null = null;
  let arcDots: InstancedMesh | null = null;
  let arcRing: Mesh | null = null;
  let arcBlast: Mesh | null = null;
  const arsenal = createArsenal();
  const hudParts = createWeaponHud();
  const live = hudParts.live;
  const hudStore = hudParts.store;
  let current: CityWeapon = 'pistol';
  let previous: CityWeapon = 'pistol';
  let nextShotAt = 0;
  let nextThrowAt = 0;
  let fireQueuedAt = -Infinity;
  let aiming = false;
  let scoped = false;
  let zoomIndex = 0;
  let touchAim = false;
  let driveBy = false;
  let wasInCar = false;
  let forceAim = false;
  let forceTrigger = false;
  let forceCookUntil = 0;
  let reload: { weapon: CityWeapon; endAt: number; total: number } | null = null;
  let cook: { startAt: number; fuseAt: number; quick: boolean; key: 'fire' | 'throw' } | null = null;
  let swing: { weapon: CityWeapon; hitAt: number } | null = null;
  let autoSwitch: { at: number; to: CityWeapon | null } | null = null;
  let autoReloadAt = 0;
  let bloom = 0;
  let burst = 0;
  let lastShotAt = -Infinity;
  let tracerCount = 0;
  let hidMe = false;
  let touchSignature = '';
  let hudAt = 0;
  let reloadKey = 0;
  let scopeKey = 0;
  let arcFrame = 0;
  let previousNow = 0;
  let builtInCrosshair: 'none' | null | undefined;
  let lastBlast: { x: number; y: number; z: number; radius: number } | null = null;
  const arcEnd = new Vector3();
  const breath = { meter: 1, holding: false, exhaustedUntil: 0 };
  const sway = { time: 0, yaw: 0, pitch: 0, amp: 0 };
  const wheel = { open: false, touch: false, pressed: false, pressAt: 0, hover: null as CityWeapon | null, x: 0, y: 0 };
  const held = new Map<object, HeldWeapons>();
  const flinches = new Map<string, { at: number; side: number }>();
  const pending: PendingCycle[] = [];
  const tossed: Toss[] = [];
  const unsubscribes: (() => void)[] = [];
  const stats = {
    shots: 0,
    hits: 0,
    heads: 0,
    last: null as null | { target: string; part: string; damage: number; weapon: string },
    trace: null as null | { kind: string; id: string | null; part: string | null; distance: number; x: number; y: number; z: number },
  };
  const origin = new Vector3();
  const aim = new Vector3();
  const direction = new Vector3();
  const muzzle = new Vector3();
  const scratch = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const hand = new Vector3();
  const velocity = new Vector3();
  const spheres: HitSphere[] = [];
  const arcPoints = Array.from({ length: ARC_POINTS }, () => new Vector3());
  const matrix = new Matrix4();
  const hiddenMatrix = new Matrix4().makeScale(0, 0, 0);

  const me = (): string => ctx.me().id;
  const spec = (): WeaponSpec => WEAPONS[current];
  const canAct = (): boolean => ctx.player.state.car < 0 && !ctx.player.state.downAt;

  const myHeld = (): HeldWeapons | undefined => held.get(ctx.player.rig);

  const flinch = (id: string, now: number): void => {
    flinches.set(id, { at: now, side: Math.random() < 0.5 ? -1 : 1 });
  };

  const markHit = (kind: 'hit' | 'head' | 'kill'): void => {
    live.hitKey += 1;
    live.hitKind = kind;
    ctx.hud.hitMarker(kind);
  };

  const select = (id: string, silent = false): void => {
    if (!isCityWeapon(id) || id === current || !arsenal.has(id)) return;
    if (!arsenal.canFire(id)) return;
    if (cook) return;
    reload = null;
    swing = null;
    autoSwitch = null;
    previous = current;
    current = id;
    nextShotAt = Math.max(nextShotAt, ctx.clock.now + 280);
    burst = 0;
    bloom = 0;
    if (!silent) ctx.audio.play('switch', { weapon: id });
  };

  const bestWeapon = (): CityWeapon => {
    const usable = arsenal.usable().filter((id) => id !== 'grenade' && WEAPONS[id].kind !== 'melee');
    const ranked = ['rifle', 'smg', 'shotgun', 'sniper', 'pistol'] as const;
    return ranked.find((id) => usable.includes(id)) ?? 'pistol';
  };

  const cycle = (step: number): void => {
    const usable = arsenal.usable();
    if (usable.length < 2) return;
    const index = usable.indexOf(current);
    const next = usable[(index + step + usable.length) % usable.length];
    if (next) select(next);
  };

  const startReload = (now: number): boolean => {
    const weapon = spec();
    if (!hasMagazine(weapon) || reload || cook) return false;
    const inClip = arsenal.loaded.get(current) ?? 0;
    if (inClip >= weapon.clip) return false;
    const spare = weapon.infinite ? Infinity : (arsenal.spare.get(current) ?? 0);
    if (spare <= 0) return false;
    const shells = weapon.perShell ? Math.min(weapon.clip - inClip, spare) : 1;
    const total = weapon.reload * 1000 * shells;
    reload = { weapon: current, endAt: now + weapon.reload * 1000, total };
    reloadKey += 1;
    ctx.audio.play('reload', { weapon: current, duration: weapon.reload });
    return true;
  };

  const finishReload = (now: number): void => {
    if (!reload || now < reload.endAt) return;
    const weapon = WEAPONS[reload.weapon];
    if (reload.weapon !== current) {
      reload = null;
      return;
    }
    if (weapon.perShell) {
      const inClip = arsenal.loaded.get(current) ?? 0;
      const spare = arsenal.spare.get(current) ?? 0;
      if (spare > 0 && inClip < weapon.clip) {
        arsenal.loaded.set(current, inClip + 1);
        arsenal.spare.set(current, spare - 1);
      }
      if ((arsenal.loaded.get(current) ?? 0) < weapon.clip && (arsenal.spare.get(current) ?? 0) > 0) {
        reload.endAt += weapon.reload * 1000;
        ctx.audio.play('reload', { weapon: current, volume: 0.8, duration: weapon.reload });
        return;
      }
      reload = null;
      ctx.audio.play('cock', { weapon: current });
      return;
    }
    arsenal.refill(current);
    reload = null;
    ctx.audio.play('cock', { weapon: current });
  };

  const currentSpread = (): number => {
    const weapon = spec();
    const state = ctx.player.state;
    const moving = Math.min(1, Math.hypot(state.vx, state.vz) / 6.5);
    if (scoped) return weapon.aimSpread + weapon.moveSpread * moving * 0.25;
    let value = (aiming ? weapon.aimSpread : weapon.spread) + weapon.moveSpread * moving * (aiming ? 0.5 : 1) + bloom;
    if (!state.grounded) value += weapon.spread * 0.8 + 0.015;
    return value;
  };

  const jitter = (base: Vector3, spread: number, out: Vector3): Vector3 => {
    out.copy(base);
    if (spread <= 0) return out;
    right.crossVectors(base, scratch.set(0, 1, 0));
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    up.crossVectors(right, base).normalize();
    const radius = Math.sqrt(Math.random()) * Math.tan(spread);
    const angle = Math.random() * Math.PI * 2;
    out.addScaledVector(right, Math.cos(angle) * radius).addScaledVector(up, Math.sin(angle) * radius);
    return out.normalize();
  };

  const refinePart = (hit: RayHit, from: Vector3, dir: Vector3): CityHitPart | null => {
    if (hit.kind !== 'actor' || !hit.id) return hit.part;
    const target = ctx.damage.target(hit.id);
    if (!target) return hit.part;
    spheres.length = 0;
    target.spheres(spheres);
    const head = spheres.find((sphere) => sphere.part === 'head');
    if (!head || head.r < 0.3) return hit.part;
    const inside = raySphere(from, dir, head.x, head.y, head.z, head.r * HEAD_CORE) !== null;
    if (inside) return 'head';
    return hit.part === 'head' ? 'body' : hit.part;
  };

  const trace = (from: Vector3, dir: Vector3, weapon: WeaponSpec, muzzleAt: Vector3): ShotTrace => {
    const car = ctx.vehicles.mine();
    let start = from;
    let range = weapon.range;
    if (car) {
      const skipCar = Math.hypot(car.x - from.x, car.y + 0.8 - from.y, car.z - from.z) + 2.4;
      start = from.clone().addScaledVector(dir, skipCar);
      range = Math.max(1, range - skipCar);
    }
    const skip = car ? 0 : from.distanceTo(ctx.camera.pivot) * 0.9;
    const hit = ctx.world.raycast(start, dir, range, { actors: true, ignore: me(), skipNear: skip, pierce: true });
    const end = hit ? hit.point.clone() : start.clone().addScaledVector(dir, range);
    scratch.subVectors(end, muzzleAt);
    const span = scratch.length();
    if (span > 0.1) {
      scratch.divideScalar(span);
      const blocked = ctx.world.raycast(muzzleAt, scratch, Math.max(0, span - 0.05), {
        vehicles: true,
        pierce: true,
        ...(car ? { ignore: car.id } : {}),
      });
      if (blocked && blocked.distance < span - 0.05)
        return { hit: blocked, end: blocked.point.clone(), distance: blocked.distance, part: null, target: null };
    }
    const target = hit?.kind === 'actor' ? hit.id : null;
    return { hit, end, distance: muzzleAt.distanceTo(end), part: hit ? refinePart(hit, from, dir) : null, target };
  };

  const placeMuzzle = (weapon: CityWeapon, out: Vector3): Vector3 => {
    const rig = ctx.player.rig;
    rig.root.updateMatrixWorld(true);
    const model = models?.held[weapon];
    out.copy(model ? model.tip : scratch.set(0, -0.66, -0.03));
    return rig.arms[1].localToWorld(out);
  };

  const ejectCasing = (weapon: CityWeapon, rig: Avatar['rig'], vx: number, vz: number, yaw: number, shell: boolean): void => {
    const model = models?.held[weapon];
    if (!model || !effects) return;
    rig.root.updateMatrixWorld(true);
    const at = rig.arms[1].localToWorld(model.port.clone());
    const side = 1.7 + Math.random() * 0.8;
    const lift = 1.6 + Math.random() * 0.9;
    velocity.set(Math.cos(yaw) * side + Math.sin(yaw) * 0.5 + vx, lift, -Math.sin(yaw) * side + Math.cos(yaw) * 0.5 + vz);
    effects.casing(at, velocity, shell);
  };

  const showFlash = (h: HeldWeapons | undefined, weapon: CityWeapon, now: number, at: Vec3): void => {
    const model = models?.held[weapon];
    const weaponSpec = WEAPONS[weapon];
    if (h && model) {
      h.flash.position.copy(model.tip);
      h.flash.rotation.set(0, Math.random() * Math.PI * 2, 0);
      h.flash.scale.setScalar(weaponSpec.flash * (0.8 + Math.random() * 0.4) * 1.6);
      h.flashUntil = Math.max(now, performance.now()) + 48;
      h.shotAt = now;
      h.kick = weaponSpec.kick;
    }
    effects?.flashLight(at, weapon === 'rocket' ? 140 : weapon === 'shotgun' || weapon === 'sniper' ? 80 : 45);
    if (!weaponSpec.auto || Math.random() < 0.3)
      effects?.smoke({ x: at.x, y: at.y + 0.05, z: at.z }, weapon === 'shotgun' || weapon === 'sniper' ? 0.5 : 0.3, 0.9, 0.45, '#d8d4cd');
  };

  const damageSource = (weapon: CityWeapon, part: CityHitPart | null, from: Vec3): DamageSource => ({
    by: me(),
    byName: ctx.me().name,
    weapon,
    ...(part ? { part } : {}),
    from: { x: from.x, y: from.y, z: from.z },
  });

  const impactAt = (result: ShotTrace, heavy: boolean, sound: boolean, weapon: CityWeapon, minor = false): void => {
    if (!effects) return;
    const hit = result.hit;
    if (!hit) return;
    const color = hit.kind === 'actor' && hit.id ? ctx.players.colorOf(hit.id) : undefined;
    const car = hit.kind === 'vehicle' && hit.id ? ctx.vehicles.get(hit.id) : undefined;
    const surface = car && hit.point.y - car.y > 0.95 ? 'glass' : hit.surface;
    effects.impact(hit.point, hit.normal, surface, hit.kind, color, heavy, minor);
    if (!sound || hit.kind === 'actor') return;
    const event = surface === 'glass' ? 'glass' : surface === 'water' ? 'splash' : 'impact';
    ctx.audio.play(event, { position: hit.point, surface, weapon, volume: event === 'splash' ? 0.5 : event === 'glass' ? 0.7 : 1 });
  };

  const fireRocket = (now: number): void => {
    const weapon = WEAPONS.rocket;
    arsenal.loaded.set('rocket', 0);
    nextShotAt = now + weapon.every * 1000;
    lastShotAt = now;
    ctx.camera.aimRay(origin, aim);
    placeMuzzle('rocket', muzzle);
    const skip = origin.distanceTo(ctx.camera.pivot) * 0.9;
    const hit = ctx.world.raycast(origin, aim, 400, { actors: true, ignore: me(), skipNear: skip });
    const target = hit ? hit.point : origin.clone().addScaledVector(aim, 400);
    direction.subVectors(target, muzzle).normalize();
    jitter(direction, currentSpread(), direction);
    projectiles?.fireRocket(muzzle, direction, me(), true);
    ctx.net.emit('weapons.rocket', {
      x: cm(muzzle.x),
      y: cm(muzzle.y),
      z: cm(muzzle.z),
      dx: round(direction.x, 1000),
      dy: round(direction.y, 1000),
      dz: round(direction.z, 1000),
    } satisfies RocketEvent);
    ctx.audio.play('rocket', { weapon: 'rocket' });
    const h = myHeld();
    showFlash(h, 'rocket', now, muzzle);
    const rig = ctx.player.rig;
    const back = rig.arms[1].localToWorld(models ? models.held.rocket.port.clone() : muzzle.clone());
    for (let index = 0; index < 4; index++)
      effects?.smoke(
        { x: back.x + (Math.random() - 0.5) * 0.4, y: back.y + (Math.random() - 0.5) * 0.3, z: back.z + (Math.random() - 0.5) * 0.4 },
        0.8 + Math.random() * 0.45,
        1.7,
        0.4,
        '#d6d2cb',
        { x: -direction.x * 4, y: 0, z: -direction.z * 4 },
      );
    ctx.camera.kick(weapon.recoil, 0);
    ctx.camera.shake(weapon.shake, 0.2);
    ctx.events.emit('shot', {
      by: me(),
      weapon: 'rocket',
      from: { x: muzzle.x, y: muzzle.y, z: muzzle.z },
      to: { x: target.x, y: target.y, z: target.z },
    });
    autoReloadAt = now + 450;
  };

  const fireGun = (now: number): void => {
    const weapon = spec();
    if (weapon.kind === 'launcher') {
      fireRocket(now);
      return;
    }
    const state = ctx.player.state;
    arsenal.loaded.set(current, Math.max(0, (arsenal.loaded.get(current) ?? 0) - 1));
    nextShotAt = now + weapon.every * 1000;
    lastShotAt = now;
    burst += 1;
    tracerCount += 1;
    stats.shots += 1;
    ctx.camera.aimRay(origin, aim);
    placeMuzzle(current, muzzle);
    const spread = currentSpread();
    const results: ShotTrace[] = [];
    for (let pellet = 0; pellet < weapon.pellets; pellet++)
      results.push(trace(origin, jitter(aim, spread, direction).clone(), weapon, muzzle));
    const traced = results[0];
    if (traced)
      stats.trace = {
        kind: traced.hit?.kind ?? 'none',
        id: traced.hit?.id ?? null,
        part: traced.part,
        distance: round(traced.distance, 100),
        x: round(traced.end.x, 100),
        y: round(traced.end.y, 100),
        z: round(traced.end.z, 100),
      };
    const totals = new Map<string, { damage: number; part: CityHitPart | null; point: Vector3 }>();
    for (const result of results) {
      const struck = result.hit;
      if (struck?.kind === 'vehicle' && struck.id && !result.target)
        ctx.vehicles.damage(struck.id, weapon.damage * falloffAt(weapon, result.distance), me());
      if (struck?.via) {
        effects?.impact(struck.via.point, direction.copy(aim).negate(), 'glass', 'vehicle', undefined, false, true);
        ctx.audio.play('glass', { position: struck.via.point, surface: 'glass', weapon: current, volume: 0.6 });
      }
      if (!result.target) continue;
      const damage =
        weapon.damage * partFactor(weapon, result.part) * falloffAt(weapon, result.distance) * (struck?.via ? GLASS_FACTOR : 1);
      const entry = totals.get(result.target);
      if (entry) {
        entry.damage += damage;
        if (result.part === 'head') entry.part = 'head';
      } else totals.set(result.target, { damage, part: result.part, point: result.end });
    }
    let headshot = false;
    for (const [target, entry] of totals) {
      const amount = Math.round(entry.damage);
      if (amount <= 0) continue;
      flinch(target, now);
      ctx.damage.apply(target, amount, damageSource(current, entry.part, muzzle));
      stats.hits += 1;
      if (entry.part === 'head') {
        stats.heads += 1;
        headshot = true;
      }
      stats.last = { target, part: entry.part ?? 'body', damage: amount, weapon: current };
    }
    if (totals.size > 0) {
      markHit(headshot ? 'head' : 'hit');
      ctx.audio.play(headshot ? 'headshot' : 'hit', { weapon: current });
    }
    const heavy = current === 'sniper';
    for (const [index, result] of results.entries()) {
      impactAt(result, heavy, index < 2, current, index >= 3);
      const showTracer = weapon.pellets > 1 || (weapon.tracer > 0 && tracerCount % weapon.tracer === 0);
      if (showTracer) effects?.tracer(muzzle, result.end, weapon.pellets > 1 ? 'pellet' : heavy ? 'sniper' : 'bullet');
    }
    const first = results[0];
    const end = first ? first.end : origin.clone().addScaledVector(aim, weapon.range);
    if (weapon.pellets > 1) {
      const ends: number[] = [];
      for (const result of results.slice(0, 16)) ends.push(cm(result.end.x), cm(result.end.y), cm(result.end.z));
      const target = [...totals.keys()][0];
      ctx.net.emit('weapons.volley', {
        w: 'shotgun',
        f: [cm(muzzle.x), cm(muzzle.y), cm(muzzle.z)],
        e: ends,
        ...(target ? { t: target } : {}),
      } satisfies VolleyEvent);
    } else {
      const target = first?.target ?? undefined;
      const packet: CityShot = {
        t: 'shot',
        id: me(),
        weapon: current,
        fx: cm(muzzle.x),
        fy: cm(muzzle.y),
        fz: cm(muzzle.z),
        tx: cm(end.x),
        ty: cm(end.y),
        tz: cm(end.z),
        ...(target ? { target } : {}),
      };
      ctx.net.send(packet);
    }
    ctx.audio.play('gunshot', { weapon: current, volume: 0.95 });
    const h = myHeld();
    showFlash(h, current, now, muzzle);
    if (current === 'shotgun' || current === 'sniper')
      pending.push({ at: now + (current === 'shotgun' ? 380 : 560), weapon: current, shell: current === 'shotgun', shooter: null });
    else ejectCasing(current, ctx.player.rig, state.vx, state.vz, state.yaw, false);
    const recoilScale = (aiming ? 0.72 : 1) * (scoped ? 0.8 : 1);
    const climb = weapon.recoil * recoilScale * (1 + Math.min(burst, 10) * 0.03);
    const yawKick =
      weapon.recoilYaw * recoilScale * ((RECOIL_PATTERN[(burst - 1) % RECOIL_PATTERN.length] ?? 0) + (Math.random() - 0.5) * 0.8);
    ctx.camera.kick(climb * (1 - weapon.climb), yawKick * 0.4);
    state.pitch = clamp(state.pitch + climb * weapon.climb, PITCH_MIN, PITCH_MAX);
    state.yaw -= yawKick * 0.6;
    if (weapon.shake > 0.1) ctx.camera.shake(weapon.shake, 0.14);
    bloom = Math.min(weapon.bloomMax, bloom + weapon.bloom);
    ctx.events.emit('shot', {
      by: me(),
      weapon: current,
      from: { x: muzzle.x, y: muzzle.y, z: muzzle.z },
      to: { x: end.x, y: end.y, z: end.z },
      ...(first?.target ? { target: first.target } : {}),
    });
    if ((arsenal.loaded.get(current) ?? 0) === 0) autoReloadAt = now + 260;
  };

  const startSwing = (now: number): void => {
    const weapon = spec();
    nextShotAt = now + weapon.every * 1000;
    swing = { weapon: current, hitAt: now + (current === 'bat' ? 170 : 95) };
    const h = myHeld();
    if (h) {
      h.swing = 1;
      h.swingKind = current === 'bat' ? 'bat' : h.swingKind === 'right' ? 'left' : 'right';
    }
    ctx.audio.play('swing', { weapon: current });
  };

  const resolveSwing = (): void => {
    if (!swing) return;
    const weapon = WEAPONS[swing.weapon];
    swing = null;
    const state = ctx.player.state;
    const chest = new Vector3(state.x, state.y + 0.85, state.z);
    ctx.camera.aimRay(origin, aim);
    const forward = scratch.set(aim.x, 0, aim.z);
    if (forward.lengthSq() < 1e-6) forward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    forward.normalize();
    let best: { id: string; score: number; point: Vector3; part: CityHitPart } | null = null;
    for (const target of ctx.damage.targets()) {
      if (target.id === me() || !target.alive()) continue;
      spheres.length = 0;
      target.spheres(spheres);
      let body: HitSphere | undefined;
      let head: HitSphere | undefined;
      let reach = Infinity;
      let point: Vector3 | null = null;
      for (const sphere of spheres) {
        if (sphere.part === 'head') head = sphere;
        if (sphere.part === 'body') body = sphere;
        const dx = sphere.x - chest.x;
        const dz = sphere.z - chest.z;
        const flat = Math.hypot(dx, dz);
        const distance = Math.hypot(dx, sphere.y - chest.y, dz) - sphere.r;
        if (distance > weapon.range) continue;
        const facing = flat > 1e-3 ? (dx * forward.x + dz * forward.z) / flat : 1;
        if (facing < 0.45 && flat > 0.55) continue;
        if (distance - facing * 0.4 < reach) {
          reach = distance - facing * 0.4;
          point = new Vector3(sphere.x, sphere.y, sphere.z).addScaledVector(new Vector3(-dx, 0, -dz).normalize(), sphere.r * 0.8);
        }
      }
      if (!point || reach === Infinity) continue;
      let part: CityHitPart = 'body';
      if (head && body) {
        const toHead = new Vector3(head.x - origin.x, head.y - origin.y, head.z - origin.z).normalize().dot(aim);
        const toBody = new Vector3(body.x - origin.x, body.y - origin.y, body.z - origin.z).normalize().dot(aim);
        if (toHead > toBody && state.pitch > -0.25) part = 'head';
      }
      if (!best || reach < best.score) best = { id: target.id, score: reach, point, part };
    }
    if (best) {
      flinch(best.id, ctx.clock.now);
      const amount = Math.round(weapon.damage * partFactor(weapon, best.part));
      ctx.damage.apply(best.id, amount, damageSource(weapon.id, best.part, chest));
      stats.hits += 1;
      if (best.part === 'head') stats.heads += 1;
      stats.last = { target: best.id, part: best.part, damage: amount, weapon: weapon.id };
      markHit(best.part === 'head' ? 'head' : 'hit');
      ctx.audio.play('melee', { weapon: weapon.id, surface: 'flesh', position: best.point });
      effects?.impact(
        best.point,
        { x: -forward.x, y: 0.3, z: -forward.z },
        'flesh',
        'actor',
        ctx.players.colorOf(best.id),
        weapon.id === 'bat',
      );
      ctx.camera.shake(weapon.shake, 0.12);
    } else {
      const hit = ctx.world.raycast(chest, aim, weapon.range, { vehicles: true });
      if (hit) {
        ctx.audio.play('melee', { weapon: weapon.id, surface: hit.surface, position: hit.point });
        effects?.impact(hit.point, hit.normal, hit.surface, 'object', undefined, false);
        ctx.camera.shake(weapon.shake * 0.6, 0.1);
      }
    }
    const end = best ? best.point : chest.clone().addScaledVector(forward, weapon.range);
    ctx.net.send({
      t: 'shot',
      id: me(),
      weapon: weapon.id,
      fx: cm(chest.x),
      fy: cm(chest.y),
      fz: cm(chest.z),
      tx: cm(end.x),
      ty: cm(end.y),
      tz: cm(end.z),
      ...(best ? { target: best.id } : {}),
    });
  };

  const throwOrigin = (out: Vector3): Vector3 => {
    const state = ctx.player.state;
    const rig = ctx.player.rig;
    rig.root.updateMatrixWorld(true);
    out.copy(models ? models.held.grenade.tip : scratch.set(0, -0.4, 0));
    rig.arms[1].localToWorld(out);
    const chest = new Vector3(state.x, state.y + 1.0, state.z);
    const offset = out.clone().sub(chest);
    const length = offset.length();
    if (length > 1e-3) {
      const hit = ctx.world.raycast(chest, offset.clone().divideScalar(length), length + 0.1, { vehicles: true });
      if (hit) out.copy(chest).addScaledVector(offset.divideScalar(length), Math.max(0, hit.distance - 0.15));
    }
    return out;
  };

  const throwVelocity = (out: Vector3): Vector3 => {
    const state = ctx.player.state;
    ctx.camera.aimRay(origin, aim);
    out.copy(aim).multiplyScalar(WEAPONS.grenade.speed);
    out.y += 3.2;
    out.x += state.vx * 0.5;
    out.z += state.vz * 0.5;
    return out;
  };

  const beginCook = (now: number, quick: boolean, key: 'fire' | 'throw'): void => {
    cook = { startAt: now, fuseAt: now + WEAPONS.grenade.fuse * 1000, quick, key };
    ctx.audio.play('pin', { weapon: 'grenade' });
  };

  const afterThrow = (now: number, quick: boolean): void => {
    nextThrowAt = now + WEAPONS.grenade.every * 1000;
    nextShotAt = Math.max(nextShotAt, now + 250);
    const left = arsenal.spare.get('grenade') ?? 0;
    if (quick) autoSwitch = { at: now + 380, to: previous === 'grenade' ? null : previous };
    else if (left <= 0) autoSwitch = { at: now + 420, to: null };
  };

  const releaseGrenade = (now: number): void => {
    if (!cook) return;
    const fuseLeft = Math.max(0, cook.fuseAt - now);
    const quick = cook.quick;
    cook = null;
    throwOrigin(hand);
    throwVelocity(velocity);
    projectiles?.throwGrenade(hand, velocity, now + fuseLeft, me(), true);
    ctx.net.emit('weapons.throw', {
      x: cm(hand.x),
      y: cm(hand.y),
      z: cm(hand.z),
      vx: cm(velocity.x),
      vy: cm(velocity.y),
      vz: cm(velocity.z),
      f: Math.round(fuseLeft),
    } satisfies ThrowEvent);
    ctx.audio.play('throw', { weapon: 'grenade' });
    arsenal.spare.set('grenade', Math.max(0, (arsenal.spare.get('grenade') ?? 0) - 1));
    const h = myHeld();
    if (h) h.throwAt = now;
    afterThrow(now, quick);
  };

  const dropGrenade = (now: number): void => {
    if (!cook) return;
    const fuseLeft = Math.max(0, cook.fuseAt - now);
    const quick = cook.quick;
    cook = null;
    const state = ctx.player.state;
    hand.set(state.x, state.y + 0.5, state.z);
    velocity.set(0, 1.5, 0);
    projectiles?.throwGrenade(hand, velocity, now + fuseLeft, me(), true);
    ctx.net.emit('weapons.throw', {
      x: cm(hand.x),
      y: cm(hand.y),
      z: cm(hand.z),
      vx: 0,
      vy: 1.5,
      vz: 0,
      f: Math.round(fuseLeft),
    } satisfies ThrowEvent);
    arsenal.spare.set('grenade', Math.max(0, (arsenal.spare.get('grenade') ?? 0) - 1));
    afterThrow(now, quick);
  };

  const cookedOff = (now: number): void => {
    if (!cook) return;
    const quick = cook.quick;
    cook = null;
    throwOrigin(hand);
    projectiles?.explodeInHand(hand, me());
    arsenal.spare.set('grenade', Math.max(0, (arsenal.spare.get('grenade') ?? 0) - 1));
    afterThrow(now, quick);
  };

  const quickThrow = (): void => {
    const now = ctx.clock.now;
    if (!canAct() || cook || wheel.open || now < nextThrowAt) return;
    if ((arsenal.spare.get('grenade') ?? 0) <= 0) {
      if (arsenal.has('grenade')) ctx.audio.play('dryfire', { weapon: 'grenade' });
      return;
    }
    if (current === 'grenade') {
      beginCook(now, false, 'throw');
      return;
    }
    reload = null;
    previous = current;
    current = 'grenade';
    beginCook(now, true, 'throw');
  };

  const onWheelMove = (event: MouseEvent): void => {
    if (!wheel.open || wheel.touch || !document.pointerLockElement) return;
    ctx.input.addLook(-event.movementX, -event.movementY, false);
    wheel.x += event.movementX;
    wheel.y += event.movementY;
    const length = Math.hypot(wheel.x, wheel.y);
    if (length > 160) {
      wheel.x *= 160 / length;
      wheel.y *= 160 / length;
    }
    if (length < 24) return;
    const id = SLOT_ORDER[wheelIndexAt(wheel.x, wheel.y)];
    if (id && arsenal.has(id) && arsenal.canFire(id)) wheel.hover = id;
  };

  const openWheel = (touch: boolean): void => {
    if (wheel.open || !canAct()) return;
    wheel.open = true;
    wheel.touch = touch;
    wheel.x = 0;
    wheel.y = 0;
    wheel.hover = current;
    if (!touch) document.addEventListener('mousemove', onWheelMove);
    ctx.audio.play('ui', { variant: 'open', volume: 0.6 });
    hudAt = 0;
    pushHud(ctx.clock.now);
  };

  const closeWheel = (): void => {
    if (!wheel.open) return;
    ctx.audio.play('ui', { variant: 'close', volume: 0.5 });
    wheel.open = false;
    wheel.touch = false;
    document.removeEventListener('mousemove', onWheelMove);
  };

  const pick = (id: CityWeapon): void => {
    closeWheel();
    select(id);
  };

  const api: WeaponUiApi = {
    get ctx() {
      return ctx;
    },
    store: hudStore,
    live,
    pick,
    closeWheel,
  };

  const blastImpulse = (center: Vec3, radius: number): void => {
    const state = ctx.player.state;
    if (state.car < 0) {
      const dx = state.x - center.x;
      const dy = state.y + 0.7 - center.y;
      const dz = state.z - center.z;
      const distance = Math.hypot(dx, dy, dz);
      const reach = radius * 1.35;
      if (distance < reach) {
        const power = 1 - distance / reach;
        const flat = Math.max(0.05, Math.hypot(dx, dz));
        state.vx += (dx / flat) * 14 * power;
        state.vz += (dz / flat) * 14 * power;
        state.vy = Math.max(state.vy, 3 + 7.5 * power);
        state.grounded = false;
      }
    }
    for (const car of ctx.vehicles.list()) {
      if (car.driver && car.driver !== me()) continue;
      const dx = car.x - center.x;
      const dz = car.z - center.z;
      const distance = Math.hypot(dx, car.y + 0.7 - center.y, dz);
      const reach = radius * 1.5;
      if (distance >= reach) continue;
      const power = 1 - distance / reach;
      const flat = Math.max(0.05, Math.hypot(dx, dz));
      const existing = tossed.find((item) => item.car === car);
      const toss: Toss = existing ?? { car, vx: 0, vy: 0, vz: 0, spin: 0, roll: 0 };
      toss.vx += (dx / flat) * 7 * power;
      toss.vz += (dz / flat) * 7 * power;
      toss.vy = Math.max(toss.vy, 2.5 + 6 * power);
      const lateral = (dx / flat) * Math.cos(car.yaw) - (dz / flat) * Math.sin(car.yaw);
      toss.spin += lateral * 1.4 * power;
      toss.roll += (lateral >= 0 ? 1 : -1) * 0.5 * power;
      if (car.driver === me()) car.speed *= 0.3;
      if (!existing) tossed.push(toss);
    }
  };

  const updateTossed = (dt: number): void => {
    for (const toss of [...tossed]) {
      const car = toss.car;
      const mine = car.driver === me();
      if (car.driver && !mine) {
        tossed.splice(tossed.indexOf(toss), 1);
        continue;
      }
      car.x += toss.vx * dt;
      car.z += toss.vz * dt;
      car.yaw += toss.spin * dt;
      const floor = ctx.world.floorAt(car.x, car.z, car.y + 0.3);
      if (!mine) {
        toss.vy -= 20 * dt;
        car.y += toss.vy * dt;
        if (car.y <= floor) {
          car.y = floor;
          if (toss.vy < -3) {
            ctx.audio.play('crash', { position: { x: car.x, y: car.y + 0.5, z: car.z }, intensity: Math.min(1, -toss.vy / 14) });
            toss.vy = -toss.vy * 0.22;
          } else toss.vy = 0;
          const grip = Math.exp(-dt * 4);
          toss.vx *= grip;
          toss.vz *= grip;
          toss.spin *= grip;
        }
      }
      toss.roll *= Math.exp(-dt * 3);
      car.lean = toss.roll;
      const pushed = ctx.world.collide(car.x, car.z, 1.0, { vehicles: false, y: car.y });
      car.x = pushed.x;
      car.z = pushed.z;
      if (Math.hypot(toss.vx, toss.vz) < 0.05 && Math.abs(toss.vy) < 0.05 && car.y <= floor + 0.01 && Math.abs(toss.spin) < 0.05) {
        car.lean = 0;
        tossed.splice(tossed.indexOf(toss), 1);
      }
    }
  };

  const remoteMuzzleFlash = (shooterId: string, weapon: CityWeapon, now: number, at: Vec3): HeldWeapons | undefined => {
    const shooter = ctx.players.get(shooterId);
    const h = shooter ? held.get(shooter.rig) : undefined;
    showFlash(h, weapon, now, at);
    return h;
  };

  const whizz = (from: Vec3, to: Vec3, target: string | undefined, weapon: CityWeapon): void => {
    if (target === me()) return;
    const listener = ctx.three.camera.position;
    scratch.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const length = scratch.length();
    if (length < 1) return;
    scratch.divideScalar(length);
    const along = clamp(
      (listener.x - from.x) * scratch.x + (listener.y - from.y) * scratch.y + (listener.z - from.z) * scratch.z,
      0,
      length,
    );
    const closest = { x: from.x + scratch.x * along, y: from.y + scratch.y * along, z: from.z + scratch.z * along };
    const miss = Math.hypot(closest.x - listener.x, closest.y - listener.y, closest.z - listener.z);
    if (miss < 2.4 && along > 3 && along < length - 0.5) ctx.audio.play('whizz', { position: closest, volume: 1 - miss / 2.4, weapon });
  };

  const remoteImpact = (from: Vec3, to: Vec3, shooter: string, heavy: boolean, sound: boolean, weapon: CityWeapon, minor = false): void => {
    scratch.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const length = scratch.length();
    if (length < 0.05) return;
    const dir = scratch.clone().divideScalar(length);
    const hit = ctx.world.raycast(from, dir, length + 0.35, { actors: true, vehicles: true, ignore: shooter });
    if (hit)
      impactAt(
        { hit, end: hit.point, distance: hit.distance, part: hit.part, target: hit.kind === 'actor' ? hit.id : null },
        heavy,
        sound,
        weapon,
        minor,
      );
  };

  const onRemoteShot = (packet: CityShot): void => {
    if (!isCityWeapon(packet.weapon)) return;
    const weapon = packet.weapon;
    const weaponSpec = WEAPONS[weapon];
    const now = ctx.clock.now;
    const from = { x: packet.fx, y: packet.fy, z: packet.fz };
    const to = { x: packet.tx, y: packet.ty, z: packet.tz };
    const shooter = ctx.players.get(packet.id);
    const h = shooter ? held.get(shooter.rig) : undefined;
    if (weaponSpec.kind === 'melee') {
      if (h) {
        h.swing = 1;
        h.swingKind = weapon === 'bat' ? 'bat' : h.swingKind === 'right' ? 'left' : 'right';
      }
      ctx.audio.play('swing', { weapon, position: from });
      if (packet.target) {
        flinch(packet.target, now);
        ctx.audio.play('melee', { weapon, surface: 'flesh', position: to });
        effects?.impact(
          to,
          { x: from.x - to.x, y: 0.3, z: from.z - to.z },
          'flesh',
          'actor',
          ctx.players.colorOf(packet.target),
          weapon === 'bat',
        );
      }
      return;
    }
    remoteMuzzleFlash(packet.id, weapon, now, from);
    if (packet.target) flinch(packet.target, now);
    if (weaponSpec.tracer > 0 && (weaponSpec.tracer === 1 || Math.random() < 0.5))
      effects?.tracer(from, to, weapon === 'sniper' ? 'sniper' : 'bullet');
    remoteImpact(from, to, packet.id, weapon === 'sniper', true, weapon);
    if (shooter && weapon !== 'sniper' && ctx.three.camera.position.distanceTo(shooter.position) < 35)
      ejectCasing(weapon, shooter.rig, shooter.state.vx, shooter.state.vz, shooter.yaw, false);
    if (weapon === 'sniper' && shooter) pending.push({ at: now + 560, weapon, shell: false, shooter: packet.id });
    ctx.audio.play('gunshot', { weapon, position: from });
    whizz(from, to, packet.target, weapon);
    ctx.events.emit('shot', { by: packet.id, weapon, from, to, ...(packet.target ? { target: packet.target } : {}) });
  };

  const onRemoteVolley = (data: VolleyEvent, from: string): void => {
    const now = ctx.clock.now;
    const start = { x: data.f[0], y: data.f[1], z: data.f[2] };
    remoteMuzzleFlash(from, 'shotgun', now, start);
    if (data.t) flinch(data.t, now);
    ctx.audio.play('gunshot', { weapon: 'shotgun', position: start });
    let first: Vec3 | null = null;
    for (let index = 0; index + 2 < data.e.length; index += 3) {
      const end = { x: data.e[index] ?? 0, y: data.e[index + 1] ?? 0, z: data.e[index + 2] ?? 0 };
      first ??= end;
      effects?.tracer(start, end, 'pellet');
      remoteImpact(start, end, from, false, index < 6, 'shotgun', index >= 9);
    }
    if (first) {
      whizz(start, first, data.t, 'shotgun');
      ctx.events.emit('shot', { by: from, weapon: 'shotgun', from: start, to: first, ...(data.t ? { target: data.t } : {}) });
    }
    const shooter = ctx.players.get(from);
    if (shooter) pending.push({ at: now + 380, weapon: 'shotgun', shell: true, shooter: from });
  };

  const onRemoteThrow = (data: ThrowEvent, from: string): void => {
    const now = ctx.clock.now;
    projectiles?.throwGrenade({ x: data.x, y: data.y, z: data.z }, { x: data.vx, y: data.vy, z: data.vz }, now + data.f, from, false);
    const shooter = ctx.players.get(from);
    const h = shooter ? held.get(shooter.rig) : undefined;
    if (h) h.throwAt = now;
    ctx.audio.play('throw', { weapon: 'grenade', position: { x: data.x, y: data.y, z: data.z } });
  };

  const onRemoteRocket = (data: RocketEvent, from: string): void => {
    const now = ctx.clock.now;
    const start = { x: data.x, y: data.y, z: data.z };
    projectiles?.fireRocket(start, { x: data.dx, y: data.dy, z: data.dz }, from, false);
    const h = remoteMuzzleFlash(from, 'rocket', now, start);
    if (h) h.emptyUntil = now + WEAPONS.rocket.reload * 1000 + 400;
    ctx.audio.play('rocket', { weapon: 'rocket', position: start });
    for (let index = 0; index < 3; index++)
      effects?.smoke({ x: data.x - data.dx * 1.2, y: data.y - data.dy * 1.2, z: data.z - data.dz * 1.2 }, 1.2, 2.2, 0.4, '#cfcac2', {
        x: -data.dx * 3,
        y: 0,
        z: -data.dz * 3,
      });
    ctx.events.emit('shot', {
      by: from,
      weapon: 'rocket',
      from: start,
      to: { x: data.x + data.dx * 50, y: data.y + data.dy * 50, z: data.z + data.dz * 50 },
    });
  };

  const crosshairStyle = (): CrosshairStyle => {
    if (driveBy) return 'gun';
    if (!canAct() || wheel.open) return 'none';
    const weapon = spec();
    if (weapon.kind === 'melee') return 'melee';
    if (weapon.kind === 'throw') return 'throw';
    if (weapon.kind === 'launcher') return 'rocket';
    return weapon.pellets > 1 ? 'shotgun' : 'gun';
  };

  const updateAim = (dt: number, now: number): void => {
    const state = ctx.player.state;
    const settings = ctx.settings.get();
    const weapon = spec();
    const wantsAim = canAct() && !wheel.open && (ctx.input.held('aim') || touchAim || forceAim);
    const wantsScope = wantsAim && current === 'sniper' && !reload;
    if (wantsAim !== aiming) {
      aiming = wantsAim;
      if (aiming && current !== 'sniper') ctx.audio.play('aim', { weapon: current, volume: 0.5 });
    }
    if (wantsScope !== scoped) {
      scoped = wantsScope;
      scopeKey += 1;
      breath.holding = false;
      ctx.audio.play('scope', { weapon: current, intensity: scoped ? 1 : 0 });
    }
    if (scoped) {
      const magnification = SCOPE_ZOOMS[zoomIndex] ?? 4;
      const fov = (2 * Math.atan(Math.tan((settings.fov * Math.PI) / 360) / magnification) * 180) / Math.PI;
      ctx.camera.setRig('weapons-aim', { distance: 0.1, shoulder: 0, height: -0.74, fov, priority: 2 });
    } else if (aiming) {
      const kind = weapon.kind;
      const rig =
        kind === 'melee'
          ? { distance: 3.3, shoulder: 0.95, height: 0, fov: settings.fov - 4, priority: 1 }
          : kind === 'throw'
            ? { distance: 3.5, shoulder: 0.95, height: 0.12, fov: settings.fov - 4, priority: 1 }
            : {
                distance: ctx.compact ? 2.9 : 2.75,
                shoulder: ctx.compact ? 0.62 : 1.05,
                height: -0.02,
                fov: settings.fov - weapon.zoom,
                priority: 1,
              };
      ctx.camera.setRig('weapons-aim', rig);
    } else ctx.camera.setRig('weapons-aim', null);
    const factor = scoped ? 0.35 : aiming ? 0.55 : cook ? 0.85 : null;
    ctx.player.setSpeedFactor('weapons-aim', factor);
    if (aiming || scoped || driveBy) ctx.player.extras.aim = 1;
    else delete ctx.player.extras.aim;
    const action = reload ? 1 : cook ? 2 : scoped ? 3 : 0;
    if (action) ctx.player.extras.wa = action;
    else delete ctx.player.extras.wa;
    if (scoped) {
      sway.time += dt;
      const wantsHold = ctx.input.held('sprint') || ctx.input.held('steady');
      if (wantsHold && breath.meter > 0 && now > breath.exhaustedUntil) {
        if (!breath.holding) ctx.audio.play('breath', { intensity: 1 });
        breath.holding = true;
        breath.meter = Math.max(0, breath.meter - dt / 4);
        if (breath.meter <= 0) {
          breath.holding = false;
          breath.exhaustedUntil = now + 1600;
          ctx.audio.play('breath', { intensity: 0.85 });
        }
      } else {
        if (breath.holding) ctx.audio.play('breath', { intensity: 0.4 });
        breath.holding = false;
        breath.meter = Math.min(1, breath.meter + dt / 2.5);
      }
      const moving = Math.min(1, Math.hypot(state.vx, state.vz) / 4);
      const target = 0.0042 * (breath.holding ? 0.1 : now < breath.exhaustedUntil ? 1.9 : 1) * (1 + moving * 2.2);
      sway.amp += (target - sway.amp) * Math.min(1, dt * 3);
      const t = sway.time;
      const yaw = (Math.sin(t * 0.83) + Math.sin(t * 2.17 + 1.3) * 0.35) * sway.amp;
      const pitch = (Math.sin(t * 1.31 + 0.4) * 0.8 + Math.sin(t * 2.9) * 0.25 + Math.sin(t * 0.5) * 0.4) * sway.amp;
      state.yaw += yaw - sway.yaw;
      state.pitch = clamp(state.pitch + pitch - sway.pitch, PITCH_MIN, PITCH_MAX);
      sway.yaw = yaw;
      sway.pitch = pitch;
      live.scopeX = (-yaw / 0.0042) * 7;
      live.scopeY = (pitch / 0.0042) * 7;
      ctx.camera.aimRay(origin, aim);
      const sighted = ctx.world.raycast(origin, aim, 650, { actors: true, ignore: me() });
      live.range = sighted ? sighted.distance : 0;
    } else {
      sway.yaw = 0;
      sway.pitch = 0;
      sway.amp = 0;
      breath.meter = Math.min(1, breath.meter + dt / 2.5);
      live.scopeX = 0;
      live.scopeY = 0;
    }
    const crosshair = canAct() ? 'none' : null;
    if (crosshair !== builtInCrosshair) {
      builtInCrosshair = crosshair;
      ctx.hud.setCrosshair('weapons', crosshair);
    }
  };

  const aimAssist = (dt: number): void => {
    if (!ctx.input.touch || !(aiming || scoped) || !canAct()) return;
    const weapon = spec();
    if (weapon.kind !== 'gun' && weapon.kind !== 'launcher') return;
    ctx.camera.aimRay(origin, aim);
    let best: { yaw: number; pitch: number; score: number } | null = null;
    const cone = scoped ? 0.035 : 0.12;
    for (const target of ctx.damage.targets()) {
      if (target.id === me() || !target.alive() || (target.kind !== 'player' && target.kind !== 'npc')) continue;
      spheres.length = 0;
      target.spheres(spheres);
      const body = spheres.find((sphere) => sphere.part === 'body') ?? spheres[0];
      if (!body) continue;
      direction.set(body.x - origin.x, body.y - origin.y, body.z - origin.z);
      const distance = direction.length();
      if (distance < 1.5 || distance > weapon.range * 0.6) continue;
      direction.divideScalar(distance);
      const angle = Math.acos(clamp(direction.dot(aim), -1, 1));
      if (angle > cone) continue;
      if (ctx.world.raycast(origin, direction, distance - 0.7, { vehicles: true })) continue;
      const score = angle / cone + distance / 300;
      if (!best || score < best.score)
        best = { yaw: Math.atan2(-direction.x, -direction.z), pitch: Math.asin(clamp(direction.y, -1, 1)), score };
    }
    if (!best) return;
    const state = ctx.player.state;
    const pull = Math.min(1, dt * (scoped ? 1.1 : 3));
    state.yaw += angleDelta(state.yaw, best.yaw) * pull;
    state.pitch = clamp(state.pitch + (best.pitch - state.pitch) * pull, PITCH_MIN, PITCH_MAX);
  };

  const updateArc = (): void => {
    if (!arcDots || !arcRing || !arcBlast || !projectiles) return;
    const show = canAct() && current === 'grenade' && (cook !== null || aiming) && !wheel.open;
    if (!show) {
      arcDots.visible = false;
      arcRing.visible = false;
      arcBlast.visible = false;
      return;
    }
    arcFrame += 1;
    if (arcFrame % 2 === 1 && arcDots.visible) return;
    throwOrigin(hand);
    throwVelocity(velocity);
    const seconds = cook ? Math.max(0.3, (cook.fuseAt - ctx.clock.now) / 1000) : WEAPONS.grenade.fuse;
    const count = projectiles.predict(hand, velocity, Math.min(3, seconds), arcPoints);
    for (let index = 0; index < ARC_POINTS; index++) {
      const point = arcPoints[index];
      if (index >= count - 1 || !point) {
        arcDots.setMatrixAt(index, hiddenMatrix);
        continue;
      }
      const size = 1 - (index / count) * 0.35;
      matrix.makeScale(size, size, size).setPosition(point);
      arcDots.setMatrixAt(index, matrix);
    }
    arcDots.instanceMatrix.needsUpdate = true;
    arcDots.visible = true;
    const end = arcPoints[Math.max(0, count - 1)];
    if (end) {
      arcEnd.copy(end);
      const floor = ctx.world.floorAt(end.x, end.z, end.y + 0.2);
      arcRing.position.set(end.x, floor + 0.05, end.z);
      arcBlast.position.set(end.x, floor + 0.04, end.z);
      arcRing.visible = true;
      arcBlast.visible = true;
    }
  };

  const updateDangers = (): void => {
    const state = ctx.player.state;
    const camera = ctx.three.camera;
    const yaw = Math.atan2(-ctx.camera.look.x, -ctx.camera.look.z);
    const list = projectiles ? projectiles.list().filter((item) => item.kind === 'grenade') : [];
    let slot = 0;
    for (const item of list) {
      if (slot >= live.dangers.length) break;
      const distance = Math.hypot(item.x - state.x, item.z - state.z);
      if (distance > 11 || !canAct()) continue;
      const danger = live.dangers[slot];
      if (!danger) break;
      const toward = Math.atan2(-(item.x - camera.position.x), -(item.z - camera.position.z));
      danger.angle = -Math.atan2(Math.sin(toward - yaw), Math.cos(toward - yaw));
      danger.distance = distance;
      danger.active = true;
      slot += 1;
    }
    for (let index = slot; index < live.dangers.length; index++) {
      const danger = live.dangers[index];
      if (danger) danger.active = false;
    }
  };

  const pushHud = (now: number): void => {
    if (now - hudAt < 66) return;
    hudAt = now;
    const state = ctx.player.state;
    const weapon = spec();
    const view = arsenal.view(current);
    const ammo: Partial<Record<CityWeapon, number>> = {};
    if (wheel.open) {
      for (const id of arsenal.owned) {
        const item = WEAPONS[id];
        if (item.kind === 'melee') continue;
        ammo[id] = item.infinite ? -1 : arsenal.rounds(id);
      }
    }
    const next: WeaponHud = {
      visible: state.car < 0 && !state.downAt,
      driveBy,
      weapon: current,
      kind: weapon.kind,
      clip: view.clip,
      reserve: view.reserve,
      clipSize: weapon.clip,
      grenades: arsenal.spare.get('grenade') ?? 0,
      reloading: reload !== null,
      reloadMs: reload ? Math.round(reload.total) : 0,
      reloadKey,
      scoped,
      zoom: SCOPE_ZOOMS[zoomIndex] ?? 4,
      breath: Math.round(breath.meter * 20) / 20,
      steady: breath.holding,
      scopeKey,
      wheel: wheel.open,
      wheelTouch: wheel.touch,
      hover: wheel.open ? wheel.hover : null,
      owned: SLOT_ORDER.filter((id) => arsenal.owned.has(id)),
      ammo,
    };
    const previousHud = hudStore.get();
    if (JSON.stringify(previousHud) !== JSON.stringify(next)) hudStore.set(next);
  };

  const pushTouch = (): void => {
    const state = ctx.player.state;
    const foot = state.car < 0 && !state.downAt;
    const signature = `${foot ? 'foot' : 'busy'}:${current}:${scoped}:${aiming}:${state.car >= 0}:${driveBy}`;
    if (signature === touchSignature) return;
    touchSignature = signature;
    const buttons: TouchButton[] = [];
    if (state.car >= 0 && !state.downAt)
      buttons.push(
        { id: 'aim', label: 'Aim', action: 'aimtoggle', color: driveBy ? '#4a2fd0' : '#7b5cff', size: 64 },
        { id: 'fire', label: 'Fire', action: 'fire', color: '#ff4f8b', size: 88, hold: true },
      );
    if (foot) {
      buttons.push(
        { id: 'weapon', label: spec().short, action: 'wheeltoggle', color: '#4b4f5c', size: 56 },
        scoped
          ? { id: 'reload', label: 'Steady', action: 'steady', color: '#2f9e6e', size: 56, hold: true }
          : { id: 'reload', label: 'Reload', action: 'reload', color: '#2f7de1', size: 56 },
        { id: 'aim', label: 'Aim', action: 'aimtoggle', color: aiming ? '#4a2fd0' : '#7b5cff', size: 64 },
        { id: 'fire', label: 'Fire', action: 'fire', color: '#ff4f8b', size: 88, hold: true },
      );
    }
    ctx.hud.touchButtons('weapons', buttons);
  };

  const animateArms = (avatar: Avatar, h: HeldWeapons, weapon: CityWeapon, action: number, now: number, dt: number): void => {
    const [left, right] = avatar.rig.arms;
    const torso = avatar.rig.torso;
    const pitch = avatar.pitch;
    h.kick *= Math.exp(-dt * 16);
    h.swing = Math.max(0, h.swing - dt * (weapon === 'bat' ? 2.6 : 4.2));
    torso.rotation.y = 0;
    const kind = WEAPONS[weapon].kind;
    if (weapon === 'fists') {
      const guardX = Math.PI / 2 + 0.55 + pitch * 0.3;
      left.rotation.set(guardX, 0, 0.3);
      right.rotation.set(guardX, 0, -0.3);
      if (h.swing > 0) {
        const amount = Math.sin(Math.PI * (1 - h.swing));
        const arm = h.swingKind === 'left' ? left : right;
        const side = h.swingKind === 'left' ? 1 : -1;
        arm.rotation.x = guardX + (Math.PI / 2 + pitch - guardX) * amount;
        arm.rotation.z = side * 0.3 * (1 - amount) + side * 0.08 * amount;
        torso.rotation.y = -side * 0.28 * amount;
      }
      return;
    }
    if (weapon === 'bat') {
      if (h.swing > 0) {
        const progress = 1 - h.swing;
        const eased = progress < 0.25 ? -(progress / 0.25) * 0.3 : ((progress - 0.25) / 0.75) ** 0.6;
        right.rotation.set(Math.PI / 2 + 1.05 - eased * 1.9, 0, -0.25 - eased * 0.55);
        left.rotation.set(Math.PI / 2 + 0.6 - eased * 1.2, 0, 0.7);
        torso.rotation.y = 0.45 - eased * 1.05;
      } else {
        right.rotation.set(Math.PI / 2 + 0.95, 0, -0.3);
        left.rotation.set(Math.PI / 2 + 0.5, 0, 0.75);
      }
      return;
    }
    if (kind === 'throw') {
      const thrown = now - h.throwAt < 320;
      if (action === 2) right.rotation.set(Math.PI / 2 + 1.75, 0, 0.12);
      else if (thrown) {
        const progress = (now - h.throwAt) / 320;
        right.rotation.set(Math.PI / 2 + 1.75 - Math.min(1, progress * 2.2) * 2.3, 0, 0.12);
      } else right.rotation.set(Math.PI / 2 - 0.35 + pitch * 0.4, 0, 0.12);
      left.rotation.set(Math.PI / 2 - 0.2 + pitch * 0.3, 0, 0.35);
      return;
    }
    const twoHands = weapon !== 'pistol' || avatar.aiming;
    const sinceShot = now - h.shotAt;
    if (weapon === 'shotgun' && sinceShot > 140 && sinceShot < 560) {
      const pump = Math.sin(((sinceShot - 140) / 420) * Math.PI);
      left.rotation.x -= pump * 0.32;
      left.rotation.z += pump * 0.08;
    }
    if (weapon === 'sniper' && sinceShot > 260 && sinceShot < 820) {
      const bolt = Math.sin(((sinceShot - 260) / 560) * Math.PI);
      right.rotation.x -= bolt * 0.18;
      right.rotation.z -= bolt * 0.22;
    }
    if (action === 1) {
      const wobble = Math.sin(now / 90) * 0.08;
      right.rotation.set(Math.PI / 2 + pitch - 0.45, 0, -0.15);
      left.rotation.set(Math.PI / 2 - 0.15 + wobble, 0, 0.78);
      return;
    }
    if (weapon === 'rocket') {
      right.rotation.set(Math.PI / 2 + pitch + 0.06, 0, 0.16);
      left.rotation.set(Math.PI / 2 + pitch + 0.02, 0, 0.5);
    } else if (action === 3) {
      right.rotation.set(Math.PI / 2 + pitch + 0.22, 0, -0.05);
      left.rotation.set(Math.PI / 2 + pitch + 0.12, 0, 0.62);
    }
    right.rotation.x += h.kick;
    if (twoHands) left.rotation.x += h.kick * 0.8;
  };

  const placeAvatars = (now: number, dt: number): void => {
    if (!models) return;
    for (const avatar of ctx.players.avatars()) {
      const rig = avatar.rig;
      let h = held.get(rig);
      if (!h) {
        h = holdWeapons(models);
        rig.arms[1].add(h.group);
        held.set(rig, h);
      }
      if (avatar.isMe) {
        const hide = (scoped && canAct()) || ctx.camera.closeUp;
        if (hide && !hidMe) {
          avatar.visible = false;
          hidMe = true;
        } else if (!hide && hidMe) {
          avatar.visible = true;
          hidMe = false;
        }
        rig.root.visible = avatar.visible;
      }
      const weapon = isCityWeapon(avatar.weapon) ? avatar.weapon : 'pistol';
      const driving = avatar.mode === 'drive' && avatar.aiming && DRIVE_BY.includes(isCityWeapon(avatar.weapon) ? avatar.weapon : 'pistol');
      const show = (avatar.mode === 'aim' || driving) && avatar.visible;
      const remote = avatar.isMe ? undefined : ctx.players.get(avatar.id);
      const action = avatar.isMe ? (reload ? 1 : cook ? 2 : scoped ? 3 : 0) : (remote?.state.wa ?? 0);
      for (const [id, group] of h.models) {
        let visible = show && id === weapon;
        if (visible && id === 'grenade') {
          const empty = avatar.isMe ? (arsenal.spare.get('grenade') ?? 0) <= 0 && !cook : false;
          visible = !empty && now - h.throwAt > 520;
        }
        group.visible = visible;
      }
      if (weapon === 'rocket') {
        const loaded = avatar.isMe
          ? (arsenal.loaded.get('rocket') ?? 0) > 0 || (reload !== null && reload.endAt - now < 900)
          : now > h.emptyUntil;
        h.warhead.visible = loaded;
      }
      h.flash.visible = show && now < h.flashUntil;
      const glinting = show && !avatar.isMe && weapon === 'sniper' && action === 3;
      h.glint.visible = glinting;
      if (glinting) {
        const distance = ctx.three.camera.position.distanceTo(avatar.rig.root.position);
        h.glint.scale.setScalar(clamp(distance * 0.028, 0.35, 3.2) * (0.85 + Math.sin(now / 70) * 0.15));
        h.glint.material.rotation = now / 900;
      }
      if (h.weapon !== weapon) {
        if (h.weapon) h.drawAt = now;
        h.weapon = weapon;
      }
      if (show && driving) {
        const right = avatar.rig.arms[1];
        const aimYaw = avatar.isMe ? ctx.player.state.yaw : (remote?.state.yaw ?? avatar.rig.root.rotation.y);
        const relative = angleDelta(avatar.rig.root.rotation.y, aimYaw);
        h.kick *= Math.exp(-dt * 16);
        right.rotation.set(Math.PI / 2 + avatar.pitch + h.kick, 0, clamp(-relative, -0.5, 2.3));
      } else if (show) {
        animateArms(avatar, h, weapon, action, now, dt);
        const draw = clamp((now - h.drawAt) / 280, 0, 1);
        if (draw < 1) {
          const [left, right] = avatar.rig.arms;
          right.rotation.x -= (1 - draw) ** 2 * 1.25;
          left.rotation.x -= (1 - draw) ** 2 * 0.9;
        }
      } else avatar.rig.torso.rotation.y = 0;
      const hit = flinches.get(avatar.id);
      if (hit) {
        const age = (now - hit.at) / 240;
        if (age >= 1) flinches.delete(avatar.id);
        else {
          const strength = Math.sin(Math.PI * Math.min(1, age * 1.6)) * (1 - age);
          avatar.rig.torso.rotation.x += 0.26 * strength;
          avatar.rig.torso.rotation.z += 0.12 * strength * hit.side;
        }
      }
    }
  };

  const service: WeaponsService = {
    get current() {
      return current;
    },
    get ammo() {
      return arsenal.rounds(current);
    },
    isAiming: () => aiming || scoped || driveBy,
    give: (id, rounds) => {
      const result = arsenal.give(id, rounds);
      if (result.fresh && isCityWeapon(id) && WEAPONS[id].kind !== 'melee' && canAct() && !cook) select(id, true);
    },
    has: (id) => arsenal.has(id),
    inventory: () => {
      const result: Record<string, number> = {};
      for (const id of arsenal.owned) result[id] = arsenal.rounds(id);
      return result;
    },
    select: (id) => {
      select(id);
    },
    reset: () => {
      cook = null;
      reload = null;
      swing = null;
      autoSwitch = null;
      closeWheel();
      touchAim = false;
      bloom = 0;
      burst = 0;
      arsenal.refill('pistol');
      if (!arsenal.canFire(current) || current === 'grenade') current = bestWeapon();
      nextShotAt = performance.now() + 300;
    },
    label: (id) => specOf(id)?.label ?? id,
    holdOf: (id): HoldPose => specOf(id)?.hold ?? 'pistol',
    maxDamage: (hitBy) => DAMAGE_CAP[hitBy] ?? 100,
    view: () => arsenal.view(current),
    verb: (hitBy) => VERBS[hitBy],
  };

  const onPickup = (kind: PickupKind): boolean => {
    if (kind === 'armor') {
      if (ctx.player.state.armor >= 100) return false;
      ctx.player.addArmor(50);
      ctx.audio.play('pickup', { weapon: 'armor' });
      ctx.hud.toast('Body armor', { tone: 'good', ms: 1400 });
      return true;
    }
    if (kind === 'ammo') {
      let added = false;
      for (const id of arsenal.owned) {
        const item = WEAPONS[id];
        if (item.kind === 'melee' || item.infinite) continue;
        added = arsenal.give(id, item.kind === 'throw' ? 1 : item.clip * 2).added || added;
      }
      if (!added) return false;
      ctx.audio.play('pickup', { weapon: 'ammo' });
      ctx.hud.toast('Ammo', { tone: 'good', ms: 1400 });
      return true;
    }
    const item = WEAPONS[kind];
    const fresh = !arsenal.has(kind);
    const result = arsenal.give(kind, item.kind === 'melee' ? 0 : item.start);
    if (!result.added) return false;
    ctx.audio.play('pickup', { weapon: kind });
    ctx.hud.toast(fresh ? item.label : `${item.label} ammo`, { tone: 'good', ms: 1400 });
    if (fresh && canAct() && !cook && kind !== 'grenade') select(kind, true);
    return true;
  };

  const onClaim = (weapon: CityWeapon, rounds: number): boolean => {
    const fresh = !arsenal.has(weapon);
    if (!arsenal.give(weapon, rounds).added) return false;
    ctx.audio.play('pickup', { weapon });
    ctx.hud.toast(fresh ? WEAPONS[weapon].label : `${WEAPONS[weapon].label} ammo`, { tone: 'good', ms: 1400 });
    if (fresh && canAct() && !cook && weapon !== 'grenade') select(weapon, true);
    return true;
  };

  const dropLoot = (): void => {
    if (!drops) return;
    const candidates = [current, bestWeapon(), 'grenade' as const].filter(
      (id) => id !== 'pistol' && WEAPONS[id].kind !== 'melee' && arsenal.has(id) && arsenal.rounds(id) > 0,
    );
    const id = candidates[0];
    if (!id) return;
    let share = Math.max(1, Math.ceil(arsenal.rounds(id) / 2));
    const amount = share;
    const spare = arsenal.spare.get(id) ?? 0;
    const fromSpare = Math.min(spare, share);
    arsenal.spare.set(id, spare - fromSpare);
    share -= fromSpare;
    if (share > 0) arsenal.loaded.set(id, Math.max(0, (arsenal.loaded.get(id) ?? 0) - share));
    const state = ctx.player.state;
    drops.drop(id, amount, { x: state.x, y: state.y, z: state.z });
  };

  const loadAssets = async (): Promise<void> => {
    const load = (file: string): Promise<Texture | null> => withTimeout(ctx.textures.load(`../weapons/${file}`, { repeat: false }), null);
    const [flash, smoke, scorch, fireball, chip, crack] = await Promise.all([
      load('flash.webp'),
      load('smoke.webp'),
      load('scorch.webp'),
      load('fireball.webp'),
      load('chip.webp'),
      load('crack.webp'),
    ]);
    models = buildWeaponModels(ctx.owned, flash, ctx.textures);
    effects = createWeaponEffects(ctx, { smoke, scorch, fireball, chip, crack });
    projectiles = createProjectiles(ctx, models, effects);
    pickups = buildPickups(ctx, ctx.world.layout.pickups, models, onPickup);
    drops = createDrops(ctx, models, onClaim);
    const dotMaterial = keep(
      ctx.owned,
      new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false }),
    );
    arcDots = new InstancedMesh(keepGeometry(ctx.owned, new SphereGeometry(0.045, 8, 6)), dotMaterial, ARC_POINTS);
    arcDots.instanceMatrix.setUsage(DynamicDrawUsage);
    arcDots.frustumCulled = false;
    arcDots.visible = false;
    for (let index = 0; index < ARC_POINTS; index++) arcDots.setMatrixAt(index, hiddenMatrix);
    const ringMaterial = keep(
      ctx.owned,
      new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false, side: DoubleSide, toneMapped: false }),
    );
    arcRing = new Mesh(keepGeometry(ctx.owned, new RingGeometry(0.32, 0.42, 40).rotateX(-Math.PI / 2)), ringMaterial);
    const blastMaterial = keep(
      ctx.owned,
      new MeshBasicMaterial({
        color: new Color('#ff5a3c'),
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      }),
    );
    const radius = WEAPONS.grenade.radius;
    arcBlast = new Mesh(keepGeometry(ctx.owned, new RingGeometry(radius - 0.12, radius, 72).rotateX(-Math.PI / 2)), blastMaterial);
    arcRing.visible = false;
    arcBlast.visible = false;
    ctx.three.scene.add(arcDots, arcRing, arcBlast);
  };

  return {
    name: 'weapons',
    init: (context) => {
      ctx = context;
      ctx.provide('weapons', service);
      ctx.input.bind('wheel', ['KeyQ']);
      const components = weaponHudComponents(api);
      unsubscribes.push(
        ctx.hud.mount('center', 'weapons-scope', components.scope),
        ctx.hud.mount('center', 'weapons-crosshair', components.crosshair),
        ctx.hud.mount('center', 'weapons-warning', components.warning),
        ctx.hud.mount('top-right', 'weapons-card', components.card),
        ctx.hud.mount('overlay', 'weapons-wheel', components.wheel),
        ctx.input.on('fire', () => {
          if (wheel.open) return;
          fireQueuedAt = performance.now();
        }),
        ctx.input.on('reload', () => {
          if (canAct() || driveBy) startReload(ctx.clock.now);
        }),
        ctx.input.on('throw', quickThrow),
        ctx.input.on('next', () => {
          if (ctx.input.held('wheel') || wheel.open) return;
          if (scoped) {
            zoomIndex = Math.max(0, zoomIndex - 1);
            return;
          }
          cycle(1);
        }),
        ctx.input.on('prev', () => {
          if (wheel.open) return;
          if (scoped) {
            zoomIndex = Math.min(SCOPE_ZOOMS.length - 1, zoomIndex + 1);
            return;
          }
          cycle(-1);
        }),
        ctx.input.on('wheeltoggle', () => {
          if (wheel.open) closeWheel();
          else openWheel(true);
        }),
        ctx.input.on('aimtoggle', () => {
          touchAim = !touchAim;
        }),
        ...SLOT_ORDER.map((id, index) =>
          ctx.input.on(`slot${index + 1}`, () => {
            if (wheel.open) return;
            select(id);
          }),
        ),
        ctx.net.on('shot', onRemoteShot),
        ctx.net.onEvent('weapons.volley', isVolleyEvent, onRemoteVolley),
        ctx.net.onEvent('weapons.throw', isThrowEvent, onRemoteThrow),
        ctx.net.onEvent('weapons.rocket', isRocketEvent, onRemoteRocket),
        ctx.events.on('explosion', ({ center, radius, by }) => {
          lastBlast = { x: round(center.x, 100), y: round(center.y, 100), z: round(center.z, 100), radius };
          effects?.blast(center, radius);
          if (by !== me()) projectiles?.onBoom(by, center);
          blastImpulse(center, radius);
        }),
        ctx.events.on('remote:leave', () => {
          const present = new Set<object>([...ctx.players.avatars()].map((avatar) => avatar.rig));
          for (const rig of [...held.keys()]) if (!present.has(rig)) held.delete(rig);
        }),
        ctx.events.on('knockout', ({ by, victim }) => {
          if (by === me() && victim !== me()) markHit('kill');
        }),
        ctx.events.on('player:hurt', ({ source }) => {
          flinch(me(), ctx.clock.now);
          if ((source.weapon !== 'bat' && source.weapon !== 'fists') || !source.from) return;
          const state = ctx.player.state;
          const dx = state.x - source.from.x;
          const dz = state.z - source.from.z;
          const length = Math.max(0.05, Math.hypot(dx, dz));
          const power = source.weapon === 'bat' ? 7.5 : 3.2;
          state.vx += (dx / length) * power;
          state.vz += (dz / length) * power;
          if (source.weapon === 'bat') {
            state.vy = Math.max(state.vy, 3.5);
            state.grounded = false;
          }
          ctx.camera.shake(source.weapon === 'bat' ? 0.35 : 0.15, 0.2);
        }),
        ctx.events.on('player:down', () => {
          if (cook) dropGrenade(ctx.clock.now);
          closeWheel();
          dropLoot();
        }),
      );
      ctx.expose('pickups', () => ctx.world.layout.pickups);
      ctx.expose('fire', () => {
        fireQueuedAt = performance.now();
      });
      ctx.expose('weapons', () => ({
        current,
        owned: [...arsenal.owned],
        ammo: arsenal.snapshot(),
        aiming,
        scoped,
        zoom: SCOPE_ZOOMS[zoomIndex],
        reloading: reload !== null,
        cooking: cook !== null,
        wheel: wheel.open,
        spread: currentSpread(),
        breath: breath.meter,
        stats: { ...stats },
        effects: effects?.counts() ?? null,
        pickups: pickups?.kinds ?? [],
        drops: drops?.count() ?? 0,
        lastBlast,
        tossed: tossed.map((item) => item.car.id),
      }));
      ctx.expose('give', (id: string, rounds: number) => {
        service.give(id, rounds);
      });
      ctx.expose('select', (id: string) => {
        select(id);
      });
      ctx.expose('aim', (on: boolean) => {
        forceAim = on;
      });
      ctx.expose('trigger', (down: boolean) => {
        forceTrigger = down;
        if (down) fireQueuedAt = performance.now();
      });
      ctx.expose('reload', () => startReload(ctx.clock.now));
      ctx.expose('throwGrenade', (cookMs = 0) => {
        quickThrow();
        forceCookUntil = performance.now() + cookMs;
      });
      ctx.expose('projectiles', () => projectiles?.list() ?? []);
      ctx.expose('arcEnd', () => ({ x: arcEnd.x, y: arcEnd.y, z: arcEnd.z, shown: arcDots?.visible ?? false }));
      ctx.expose('wheel', (open: boolean, id?: string) => {
        if (open) {
          openWheel(true);
          if (id && isCityWeapon(id) && arsenal.has(id)) wheel.hover = id;
        } else if (id && isCityWeapon(id)) pick(id);
        else closeWheel();
      });
      return loadAssets();
    },
    update: (dt) => {
      const now = ctx.clock.now;
      const state = ctx.player.state;
      if (!canAct()) {
        if (cook) dropGrenade(now);
        if (wheel.open) closeWheel();
      }
      const inCar = state.car >= 0;
      if (inCar !== wasInCar) {
        wasInCar = inCar;
        touchAim = false;
      }
      const wantsDriveBy = inCar && !state.downAt && (ctx.input.held('aim') || touchAim || forceAim);
      if (wantsDriveBy !== driveBy) {
        driveBy = wantsDriveBy;
        if (driveBy) {
          const id = DRIVE_BY.includes(current) ? current : arsenal.canFire('smg') ? 'smg' : 'pistol';
          select(id, true);
          ctx.audio.play('aim', { weapon: id, volume: 0.5 });
        }
      }
      const wheelHeld = ctx.input.held('wheel');
      if (wheelHeld && !wheel.pressed) {
        wheel.pressed = true;
        wheel.pressAt = now;
      }
      if (wheel.pressed && wheelHeld && !wheel.open && now - wheel.pressAt > WHEEL_HOLD_MS) openWheel(false);
      if (wheel.pressed && !wheelHeld) {
        wheel.pressed = false;
        if (wheel.open && !wheel.touch) {
          const choice = wheel.hover;
          closeWheel();
          if (choice) select(choice);
        } else if (!wheel.open) cycle(1);
      }
      finishReload(now);
      if (autoReloadAt && now >= autoReloadAt) {
        autoReloadAt = 0;
        if ((arsenal.loaded.get(current) ?? 0) === 0 && (canAct() || driveBy)) startReload(now);
      }
      if (autoSwitch && now >= autoSwitch.at) {
        const to = autoSwitch.to && arsenal.canFire(autoSwitch.to) ? autoSwitch.to : bestWeapon();
        autoSwitch = null;
        if (!cook) {
          if (current === 'grenade' && (arsenal.spare.get('grenade') ?? 0) <= 0) current = to;
          else if (to !== current) select(to, true);
        }
      }
      for (const cycleItem of [...pending]) {
        if (now < cycleItem.at) continue;
        pending.splice(pending.indexOf(cycleItem), 1);
        if (cycleItem.shooter === null) {
          ctx.audio.play('bolt', { weapon: cycleItem.weapon });
          if (current === cycleItem.weapon && canAct())
            ejectCasing(cycleItem.weapon, ctx.player.rig, state.vx, state.vz, state.yaw, cycleItem.shell);
        } else {
          const remote = ctx.players.get(cycleItem.shooter);
          if (remote && remote.state.weapon === cycleItem.weapon && ctx.three.camera.position.distanceTo(remote.position) < 35)
            ejectCasing(cycleItem.weapon, remote.rig, remote.state.vx, remote.state.vz, remote.yaw, cycleItem.shell);
        }
      }
      updateAim(dt, now);
      aimAssist(dt);
      const weapon = spec();
      const triggerDown = ctx.input.held('fire') || forceTrigger;
      const frameGap = previousNow ? Math.max(dt * 1000, now - previousNow) : dt * 1000;
      previousNow = now;
      const pressed = now - fireQueuedAt < FIRE_BUFFER_MS + frameGap;
      if (!triggerDown && now - lastShotAt > 260) burst = 0;
      bloom *= Math.exp(-dt * (triggerDown ? 2.5 : 6));
      if ((canAct() || (driveBy && DRIVE_BY.includes(current))) && !wheel.open) {
        if (weapon.kind === 'gun' || weapon.kind === 'launcher') {
          if ((pressed || (weapon.auto && triggerDown)) && now >= nextShotAt) {
            const inClip = arsenal.loaded.get(current) ?? 0;
            if (reload && weapon.perShell && inClip > 0) reload = null;
            if (!reload) {
              fireQueuedAt = -Infinity;
              if (inClip > 0) fireGun(now);
              else if (!startReload(now)) {
                ctx.audio.play('dryfire', { weapon: current });
                nextShotAt = now + 300;
                if (!arsenal.canFire(current)) autoSwitch = { at: now + 350, to: null };
              }
            }
          }
        } else if (weapon.kind === 'melee') {
          if ((pressed || (weapon.auto && triggerDown)) && now >= nextShotAt) {
            fireQueuedAt = -Infinity;
            startSwing(now);
          }
        } else if (!cook && pressed && now >= nextShotAt && now >= nextThrowAt) {
          fireQueuedAt = -Infinity;
          if ((arsenal.spare.get('grenade') ?? 0) > 0) beginCook(now, false, 'fire');
        }
      }
      if (swing && now >= swing.hitAt) resolveSwing();
      if (cook) {
        const holding = now < forceCookUntil || (cook.key === 'fire' ? ctx.input.held('fire') || forceTrigger : ctx.input.held('throw'));
        if (now >= cook.fuseAt) cookedOff(now);
        else if (!holding) releaseGrenade(now);
      }
      updateTossed(dt);
      projectiles?.update(dt, now);
      pickups?.update(now, ctx.clock.elapsed);
      drops?.update(now, ctx.clock.elapsed);
      effects?.update(dt);
      live.spread = canAct() || driveBy ? (spec().kind === 'gun' || spec().kind === 'launcher' ? currentSpread() : 0.004) : 0;
      live.crosshair = crosshairStyle();
      live.cook = cook ? clamp((now - cook.startAt) / (cook.fuseAt - cook.startAt), 0, 1) : 0;
      updateDangers();
      updateArc();
      pushHud(now);
      pushTouch();
    },
    lateUpdate: (dt) => {
      placeAvatars(ctx.clock.now, dt);
    },
    dispose: () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
      document.removeEventListener('mousemove', onWheelMove);
      ctx.hud.touchButtons('weapons', []);
      ctx.hud.setCrosshair('weapons', null);
      ctx.camera.setRig('weapons-aim', null);
      ctx.player.setSpeedFactor('weapons-aim', null);
    },
  };
}

export const WEAPON_SYSTEMS: readonly SystemFactory[] = [createWeaponsSystem];
