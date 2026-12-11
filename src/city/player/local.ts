import { callCache } from '../../history';
import { BEAN_COLORS, recolorBean } from '../../race/visuals';
import { isCityWeapon, type CityHitBy, type CityStateExtras } from '../packets';
import { clamp, round } from '../core/math';
import type { DamageSource, FeedEntry, GameContext, HitSphere, LocalPlayerState, PlayerService, System } from '../core/types';
import { SEA_FROM } from '../world/layout';
import { createAvatar, hitSpheres, placeAvatar, type AvatarParts } from './avatar';
import { wearHair } from './facialhair';

const MAX_HP = 100;
export const PLAYER_RADIUS = 0.45;
const STEP = 1 / 30;
const WALK_SPEED = 6.5;
const SPRINT_SPEED = 10.5;
const GROUND_ACCEL = 45;
const AIR_ACCEL = 10;
const GRAVITY = -26;
const JUMP_SPEED = 9;
export const RESPAWN_MS = 4000;
const SAFE_MS = 1500;
const SEND_EVERY_MS = 66;
const MOUSE_SENSITIVITY = 0.0022;
const TOUCH_SENSITIVITY = 0.006;
const PITCH_MIN = -0.85;
const PITCH_MAX = 0.75;
const chosenColors = callCache(new Map<string, string>());
const SELF_VERBS: Partial<Record<CityHitBy, string>> = {
  grenade: 'blew themselves up',
  rocket: 'blew themselves up',
  explosion: 'got caught in a blast',
  fall: 'fell too far',
  car: 'crashed out',
};

function pickColor(taken: Set<string>): string {
  const free = BEAN_COLORS.filter((color) => !taken.has(color));
  const pool = free.length > 0 ? free : BEAN_COLORS;
  return pool[Math.floor(Math.random() * pool.length)] ?? BEAN_COLORS[0];
}

export interface LocalPlayerDriver extends PlayerService {
  parts: AvatarParts;
  faceBox: [number, number, number] | null;
  lookedAt: () => number;
}

export function createLocalPlayerSystem(): System {
  let ctx: GameContext;
  let parts: AvatarParts;
  let jumpQueued = false;
  let sendClock = 0;
  let lookedAt = 0;
  let stride = 0;
  let wasGrounded = true;
  const speedFactors = new Map<string, number>();
  const frozenBy = new Set<string>();
  const extras: CityStateExtras = {};
  const state: LocalPlayerState = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: -0.08,
    grounded: true,
    hp: MAX_HP,
    armor: 0,
    downAt: 0,
    fall: 0,
    safeUntil: 0,
    knockedBy: '',
    car: -1,
    kos: 0,
    color: BEAN_COLORS[0],
  };
  const unsubscribes: (() => void)[] = [];

  const alive = (): boolean => state.downAt === 0;

  const feedEntry = (solo: boolean, by: string, byColor: string, name: string, color: string, weapon: CityHitBy): FeedEntry => {
    if (solo) return { by: name, byColor: color, name, color, weapon, solo: true, verb: SELF_VERBS[weapon] ?? 'knocked themselves out' };
    const verb = ctx.weapons.verb?.(weapon);
    return { by, byColor, name, color, weapon, ...(verb ? { verb } : {}) };
  };

  const placeAt = (x: number, z: number, yaw: number): void => {
    Object.assign(state, { x, z, y: ctx.world.floorAt(x, z, 50), vx: 0, vy: 0, vz: 0, yaw });
  };

  const knockOut = (source: DamageSource, now: number): void => {
    const byName = source.byName ?? ctx.players.nameOf(source.by);
    if (state.car >= 0) ctx.vehicles.exit();
    state.downAt = now;
    state.knockedBy = byName;
    state.hp = 0;
    ctx.audio.play('ko');
    ctx.fx.puff({ x: state.x, y: state.y + 0.8, z: state.z }, '#ffffff', 2.4);
    const me = ctx.me();
    ctx.net.send({ t: 'ko', id: me.id, name: me.name.slice(0, 28), by: source.by, byName: byName.slice(0, 28), weapon: source.weapon });
    ctx.hud.feed(feedEntry(source.by === me.id, byName, ctx.players.colorOf(source.by), me.name, state.color, source.weapon));
    ctx.events.emit('player:down', { by: source.by, weapon: source.weapon });
    ctx.events.emit('knockout', { victim: me.id, by: source.by, weapon: source.weapon });
  };

  const receive = (amount: number, source: DamageSource): void => {
    const now = performance.now();
    if (state.downAt || now < state.safeUntil || amount <= 0) return;
    let damage = amount;
    if (state.armor > 0 && source.weapon !== 'fall') {
      const absorbed = Math.min(state.armor, damage * 0.65);
      state.armor = Math.max(0, state.armor - absorbed);
      damage -= absorbed;
    }
    state.hp = Math.max(0, state.hp - damage);
    ctx.hud.hurt(damage, source.from);
    ctx.audio.play('hurt');
    if (source.weapon === 'car' && source.from) {
      const dx = state.x - source.from.x;
      const dz = state.z - source.from.z;
      const length = Math.max(0.01, Math.hypot(dx, dz));
      state.vx = (dx / length) * 11;
      state.vz = (dz / length) * 11;
      state.vy = 7;
      state.grounded = false;
    }
    ctx.events.emit('player:hurt', { amount: damage, source });
    if (state.hp <= 0) knockOut(source, now);
  };

  const respawn = (now: number): void => {
    const spawns = ctx.world.layout.spawns;
    let best = spawns[0] ?? { x: 0, z: 0, yaw: 0 };
    let bestScore = -1;
    for (const spot of spawns) {
      let nearest = 400;
      for (const remote of ctx.players.list())
        nearest = Math.min(nearest, Math.hypot(remote.position.x - spot.x, remote.position.z - spot.z));
      const score = nearest + Math.random() * 25;
      if (score > bestScore) {
        bestScore = score;
        best = spot;
      }
    }
    placeAt(best.x, best.z, best.yaw);
    Object.assign(state, { pitch: -0.08, hp: MAX_HP, armor: 0, downAt: 0, fall: 0, safeUntil: now + SAFE_MS, knockedBy: '' });
    ctx.weapons.reset();
    ctx.audio.play('respawn');
    ctx.events.emit('player:spawn', { x: state.x, z: state.z });
  };

  const walk = (dt: number, forward: number, right: number, sprint: boolean): void => {
    const fx = -Math.sin(state.yaw);
    const fz = -Math.cos(state.yaw);
    const rx = Math.cos(state.yaw);
    const rz = -Math.sin(state.yaw);
    let wx = fx * forward + rx * right;
    let wz = fz * forward + rz * right;
    const length = Math.hypot(wx, wz);
    if (length > 1) {
      wx /= length;
      wz /= length;
    }
    let factor = state.x > SEA_FROM && state.y < -0.05 && state.y > -2 ? Math.max(0.45, 1 + state.y * 0.6) : 1;
    for (const value of speedFactors.values()) factor *= value;
    const frozen = frozenBy.size > 0;
    const speed = state.downAt || frozen ? 0 : (sprint ? SPRINT_SPEED : WALK_SPEED) * factor;
    const dvx = wx * speed - state.vx;
    const dvz = wz * speed - state.vz;
    const change = Math.hypot(dvx, dvz);
    const step = (state.grounded ? GROUND_ACCEL : AIR_ACCEL) * dt;
    const scale = change > step ? step / change : 1;
    state.vx += dvx * scale;
    state.vz += dvz * scale;
    if (jumpQueued && state.grounded && !state.downAt && !frozen) {
      state.vy = JUMP_SPEED;
      state.grounded = false;
      ctx.audio.play('jump', { volume: 0.7 });
    }
    jumpQueued = false;
    const moved = ctx.world.collide(state.x + state.vx * dt, state.z + state.vz * dt, PLAYER_RADIUS, { y: state.y });
    state.x = moved.x;
    state.z = moved.z;
    const floor = ctx.world.floorAt(state.x, state.z, state.y);
    state.vy += GRAVITY * dt;
    state.y += state.vy * dt;
    if (state.y <= floor) {
      if (!state.grounded && state.vy < -6)
        ctx.audio.play('land', { surface: ctx.world.surfaceAt(state.x, state.z, floor), volume: Math.min(1, -state.vy / 18) });
      state.y = floor;
      state.vy = 0;
      state.grounded = true;
    } else if (state.grounded && state.y - floor < 0.3 && state.vy <= 0) {
      state.y = floor;
      state.vy = 0;
    } else state.grounded = false;
  };

  const sendState = (): void => {
    const me = ctx.me();
    const car = ctx.vehicles.mine();
    const moving = Math.hypot(state.vx, state.vz) > 0.8;
    const anim = state.downAt ? 'down' : car ? 'drive' : !state.grounded ? 'jump' : moving ? 'run' : 'idle';
    const face = service.faceBox;
    const weapon = ctx.weapons.current;
    ctx.net.send({
      t: 'state',
      id: me.id,
      name: me.name.slice(0, 28),
      color: state.color,
      x: round(state.x, 100),
      y: round(state.y, 100),
      z: round(state.z, 100),
      yaw: round(state.yaw, 1000),
      pitch: round(state.pitch, 1000),
      vx: round(state.vx, 100),
      vz: round(state.vz, 100),
      hp: Math.round(state.hp),
      weapon: isCityWeapon(weapon) ? weapon : 'pistol',
      anim,
      ...(car && car.networked
        ? { car: car.id, carX: round(car.x, 100), carZ: round(car.z, 100), carYaw: round(car.yaw, 1000), carSpeed: round(car.speed, 100) }
        : {}),
      ...(face ? { face } : {}),
      kos: state.kos,
      ...(state.armor > 0 ? { armor: Math.round(state.armor) } : {}),
      ...extras,
    });
  };

  const service: LocalPlayerDriver = {
    get id() {
      return ctx.me().id;
    },
    state,
    get rig() {
      return parts.avatar.rig;
    },
    extras,
    alive,
    heal: (amount) => {
      if (!alive()) return;
      state.hp = clamp(state.hp + amount, 0, MAX_HP);
    },
    addArmor: (amount) => {
      state.armor = clamp(state.armor + amount, 0, 100);
    },
    teleport: (x, z, yaw = state.yaw, y) => {
      if (state.car >= 0) ctx.vehicles.exit();
      placeAt(x, z, yaw);
      if (y !== undefined) state.y = y;
    },
    setSpeedFactor: (owner, factor) => {
      if (factor === null) speedFactors.delete(owner);
      else speedFactors.set(owner, factor);
    },
    setFrozen: (owner, frozen) => {
      if (frozen) frozenBy.add(owner);
      else frozenBy.delete(owner);
    },
    get parts() {
      return parts;
    },
    faceBox: null,
    lookedAt: () => lookedAt,
  };

  return {
    name: 'player',
    init: (context) => {
      ctx = context;
      const me = ctx.me();
      state.color = chosenColors.get(ctx.roomId) ?? pickColor(new Set());
      chosenColors.set(ctx.roomId, state.color);
      parts = createAvatar(ctx.owned, me.id, state.color, null, true);
      ctx.three.scene.add(parts.avatar.rig.root, parts.stars);
      ctx.provide('player', service);
      const spawns = ctx.world.layout.spawns;
      const first = spawns[Math.floor(Math.random() * spawns.length)] ?? { x: 0, z: 0, yaw: 0 };
      placeAt(first.x, first.z, first.yaw);
      unsubscribes.push(
        ctx.damage.register({
          id: me.id,
          kind: 'me',
          alive,
          spheres: (out: HitSphere[]) => {
            out.push(...hitSpheres(state.x, state.y, state.z, state.fall));
          },
          receive,
        }),
        ctx.input.on('jump', () => {
          if (state.car < 0) jumpQueued = true;
        }),
        ctx.net.on('state', (packet) => {
          if (packet.color === state.color && packet.id < ctx.me().id) {
            const taken = new Set([...ctx.players.list()].map((remote) => remote.state.color));
            taken.add(packet.color);
            state.color = pickColor(taken);
            chosenColors.set(ctx.roomId, state.color);
            recolorBean(parts.avatar.rig, state.color);
          }
        }),
        ctx.net.on('ko', (packet) => {
          ctx.hud.feed(
            feedEntry(
              packet.by === packet.id,
              packet.byName,
              ctx.players.colorOf(packet.by),
              packet.name,
              ctx.players.colorOf(packet.id),
              packet.weapon ?? 'pistol',
            ),
          );
          if (packet.by === ctx.me().id) {
            state.kos += 1;
            ctx.hud.toast(packet.weapon === 'car' ? `You ran over ${packet.name}` : `You knocked out ${packet.name}`, {
              tone: 'good',
              ms: 4000,
            });
            ctx.hud.hitMarker('kill');
            ctx.audio.play('kill', { volume: 0.6 });
          }
          ctx.events.emit('knockout', { victim: packet.id, by: packet.by, weapon: packet.weapon ?? 'pistol' });
          const victim = ctx.players.get(packet.id);
          if (victim) ctx.fx.puff({ x: victim.position.x, y: victim.position.y + 0.8, z: victim.position.z }, '#ffffff', 2.4);
        }),
      );
      ctx.expose('me', () => ({ ...state, weapon: ctx.weapons.current, ammo: ctx.weapons.ammo }));
      ctx.expose('teleport', (x: number, z: number, yaw = state.yaw, y?: number) => {
        service.teleport(x, z, yaw, y);
      });
      ctx.expose('myFace', () => parts.avatar.rig.face.shown);
      sendState();
    },
    update: (dt) => {
      const now = ctx.clock.now;
      const look = ctx.input.takeLook();
      if (look.dx !== 0 || look.dy !== 0) {
        const settings = ctx.settings.get();
        const sensitivity = (look.touch ? TOUCH_SENSITIVITY : MOUSE_SENSITIVITY) * settings.sensitivity;
        const zoom = ctx.camera.camera.fov / settings.fov;
        state.yaw -= look.dx * sensitivity * zoom;
        state.pitch = clamp(state.pitch - look.dy * sensitivity * zoom * (settings.invertY ? -1 : 1), PITCH_MIN, PITCH_MAX);
        lookedAt = now;
      }
      if (state.downAt && now - state.downAt > RESPAWN_MS) respawn(now);
      state.fall += ((state.downAt ? 1 : 0) - state.fall) * Math.min(1, dt * 9);
      if (state.car < 0) {
        const move = ctx.input.move();
        const steps = Math.ceil(dt / STEP);
        const sprint = ctx.input.held('sprint') && !ctx.weapons.isAiming();
        for (let step = 0; step < steps; step++) walk(dt / steps, state.downAt ? 0 : move.forward, state.downAt ? 0 : move.right, sprint);
        const speed = Math.hypot(state.vx, state.vz);
        if (state.grounded && speed > 1.2 && !state.downAt) {
          stride += speed * dt;
          const every = speed > 8 ? 1.05 : 0.78;
          if (stride > every) {
            stride = 0;
            ctx.audio.play('footstep', { surface: ctx.world.surfaceAt(state.x, state.z, state.y), volume: speed > 8 ? 0.9 : 0.6 });
          }
        }
        if (state.grounded && !wasGrounded) stride = 0;
        wasGrounded = state.grounded;
      } else jumpQueued = false;
      sendClock += dt * 1000;
      if (sendClock >= SEND_EVERY_MS) {
        sendClock = Math.min(sendClock - SEND_EVERY_MS, SEND_EVERY_MS);
        sendState();
      }
    },
    lateUpdate: (dt) => {
      const car = ctx.vehicles.mine();
      const avatar = parts.avatar;
      avatar.weapon = ctx.weapons.current;
      avatar.pitch = state.pitch;
      avatar.aiming = ctx.weapons.isAiming();
      avatar.mode = car ? 'drive' : state.downAt ? 'none' : 'aim';
      placeAvatar(parts, ctx.weapons.holdOf(avatar.weapon), {
        x: state.x,
        y: state.y,
        z: state.z,
        yaw: car ? car.yaw : state.yaw,
        fall: state.fall,
        speed: car ? 0 : Math.hypot(state.vx, state.vz),
        airborne: !state.grounded && !car,
        dt,
      });
      wearHair(ctx.owned, parts.avatar.rig, extras.beard ?? 0);
    },
    dispose: () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    },
  };
}
