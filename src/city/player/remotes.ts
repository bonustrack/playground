import type { PerspectiveCamera } from 'three';
import { Frustum, Matrix4, Sphere, Vector3 } from 'three';
import type { GameContext } from '../core/context';
import { hullBlocked, raycast } from '../sim/collision';
import { STATE_FLAGS, type CityState, type Outgoing } from '../packets';
import { eyeHeight } from '../sim/movement';
import type { ShotTarget } from '../sim/combat';
import type { Pose } from '../sim/hitboxes';
import type { WeaponSlot } from '../sim/state';
import { toRadians } from '../sim/trig';
import { weaponIn } from '../weapons/specs';
import { createBody, lodForDistance, type Body } from './body';
import { lookOf } from '../match/rules';
import type { CharacterAssets, Team } from './characters';

export interface Snapshot {
  k: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  duck: number;
  flags: number;
  reloadEnd: number;
  empty: boolean;
  slot: WeaponSlot;
  life: number;
}

export interface Remote {
  id: string;
  team: Team;
  body: Body | null;
  lod: number;
  animateIn: number;
  seen: boolean;
  snapshots: Snapshot[];
  shown: Snapshot | null;
  lastShot: number;
  firedAt: number;
  life: number;
  violations: number;
  rejected: Snapshot | null;
  stride: number;
}

export interface Remotes {
  onState: (packet: Outgoing<CityState> & { id: string }) => void;
  at: (id: string, tick: number) => Snapshot | null;
  get: (id: string) => Remote | undefined;
  targets: (tick: number) => ShotTarget[];
  update: (renderTick: number, dt: number, camera: PerspectiveCamera) => void;
  attach: (assets: CharacterAssets) => void;
  list: () => Remote[];
  dispose: () => void;
}

const MAX_SNAPSHOTS = 40;
const MAX_SPEED = 10;
const MAX_RISE = 7;
const MAX_FALL = 40;
const SLACK = 0.6;
const RESYNC_AFTER = 20;
const EXTRAPOLATE_TICKS = 6;
const TOP_LOD_LIMIT = { desktop: 4, phone: 2 };

export function animationInterval(distance: number, compact: boolean): number {
  if (compact) return distance < 16 ? 1 / 24 : 1 / 12;
  return distance < 16 ? 0 : distance < 32 ? 1 / 30 : 1 / 20;
}

function reachable(from: { k: number; x: number; y: number; z: number }, to: Snapshot): boolean {
  const seconds = Math.max(0, to.k - from.k) / 60;
  const across = Math.hypot(to.x - from.x, to.z - from.z);
  const rise = to.y - from.y;
  return across <= seconds * MAX_SPEED + SLACK && rise <= seconds * MAX_RISE + SLACK && -rise <= seconds * MAX_FALL + SLACK;
}

function lerpAngle(from: number, to: number, amount: number): number {
  let delta = (to - from) % 65536;
  if (delta > 32768) delta -= 65536;
  if (delta < -32768) delta += 65536;
  return from + delta * amount;
}

export function createRemotes(ctx: GameContext): Remotes {
  const remotes = new Map<string, Remote>();
  const { map } = ctx;
  for (const id of ctx.config.roster) {
    if (id === ctx.myId) continue;
    remotes.set(id, { id, team: lookOf(ctx.config, id), body: null, lod: -1, animateIn: 0, seen: false, snapshots: [], shown: null, lastShot: 0, firedAt: -Infinity, life: 0, violations: 0, rejected: null, stride: 0 });
  }
  const frustum = new Frustum();
  const projection = new Matrix4();
  const sphere = new Sphere(new Vector3(), 2.4);
  const order: { remote: Remote; distance: number; seen: boolean }[] = [];
  const slots = [...remotes.values()].map((remote) => ({ remote, distance: 0, seen: false }));

  const sample = (remote: Remote, tick: number): Snapshot | null => {
    const list = remote.snapshots;
    const last = list[list.length - 1];
    if (!last) return null;
    if (tick >= last.k) {
      const ahead = Math.min(EXTRAPOLATE_TICKS, tick - last.k) / 60;
      return { ...last, x: last.x + last.vx * ahead, y: last.y + Math.max(0, last.vy) * ahead, z: last.z + last.vz * ahead };
    }
    for (let index = list.length - 2; index >= 0; index--) {
      const a = list[index];
      const b = list[index + 1];
      if (!a || !b || a.k > tick) continue;
      const t = (tick - a.k) / Math.max(1, b.k - a.k);
      return {
        ...b,
        k: tick,
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
        yaw: lerpAngle(a.yaw, b.yaw, t),
        pitch: a.pitch + (b.pitch - a.pitch) * t,
        duck: a.duck + (b.duck - a.duck) * t,
      };
    }
    return list[0] ?? null;
  };

  const alive = (id: string, life: number): boolean => {
    const player = ctx.ledger.players.get(id);
    return player !== undefined && player.alive && player.life === life && !player.left;
  };

  return {
    onState: (packet) => {
      if (packet.m !== ctx.config.match) return;
      const id = packet.bot ?? packet.id;
      const remote = remotes.get(id);
      if (!remote) return;
      const now = ctx.tick();
      if (packet.k > now + 90) return;
      const snapshot: Snapshot = {
        k: packet.k,
        x: packet.p[0] / 1000,
        y: packet.p[1] / 1000,
        z: packet.p[2] / 1000,
        vx: packet.u[0] / 1000,
        vy: packet.u[1] / 1000,
        vz: packet.u[2] / 1000,
        yaw: packet.a[0],
        pitch: packet.a[1],
        duck: packet.d,
        flags: packet.f,
        reloadEnd: packet.r ? packet.k + Math.abs(packet.r) : 0,
        empty: (packet.r ?? 0) < 0,
        slot: packet.w === 2 ? 2 : 1,
        life: packet.l,
      };
      const inside =
        snapshot.x > ctx.world.minX - 2 && snapshot.x < ctx.world.maxX + 2 && snapshot.z > ctx.world.minZ - 2 && snapshot.z < ctx.world.maxZ + 2 && snapshot.y > map.floor - 4 && snapshot.y < 30;
      const speed = Math.hypot(snapshot.vx, snapshot.vy, snapshot.vz);
      if (!inside || speed > 45) return;
      if (packet.c) ctx.faces.setCrop(id, packet.c);
      if (!alive(id, packet.l)) return;
      const player = ctx.ledger.players.get(id);
      const previous = remote.snapshots[remote.snapshots.length - 1];
      const sameLife = previous !== undefined && previous.life === snapshot.life;
      if (sameLife && snapshot.k <= previous.k) return;
      const spawn = map.spawns[player?.spawnIndex ?? -1];
      const anchor = sameLife ? previous : spawn ? { k: player?.spawnedAt ?? snapshot.k, x: spawn.x, y: spawn.y, z: spawn.z } : null;
      const plausible = anchor !== null && reachable(anchor, snapshot) && !hullBlocked(ctx.world, { x: snapshot.x, y: snapshot.y + 0.1, z: snapshot.z, half: 0.2, height: 0.9 });
      if (!plausible) {
        const chain = remote.rejected;
        remote.rejected = snapshot;
        remote.violations = chain && chain.life === snapshot.life && reachable(chain, snapshot) ? remote.violations + 1 : 1;
        if (remote.violations < RESYNC_AFTER || !sameLife) return;
      }
      if (!sameLife) remote.snapshots.length = 0;
      remote.violations = 0;
      remote.rejected = null;
      if (remote.life !== snapshot.life) {
        remote.life = snapshot.life;
        remote.lastShot = 0;
      }
      remote.snapshots.push(snapshot);
      if (remote.snapshots.length > MAX_SNAPSHOTS) remote.snapshots.shift();
      const spec = weaponIn(snapshot.slot);
      for (const [seq, ex, ey, ez, hit] of packet.s ?? []) {
        if (seq <= remote.lastShot) continue;
        remote.lastShot = seq;
        remote.firedAt = packet.k;
        const body = remote.body;
        const from = body?.root.visible ? body.muzzle() : eyeOf(snapshot);
        body?.fire();
        let tx = ex / 1000;
        let ty = ey / 1000;
        let tz = ez / 1000;
        const length = Math.hypot(tx - from.x, ty - from.y, tz - from.z);
        if (length > spec.range) {
          const scale = spec.range / length;
          tx = from.x + (tx - from.x) * scale;
          ty = from.y + (ty - from.y) * scale;
          tz = from.z + (tz - from.z) * scale;
        }
        ctx.fx.tracer(body?.muzzle ?? (() => from), { x: tx, y: ty, z: tz }, true);
        if (hit === 1) ctx.fx.blood(tx, ty, tz);
        else {
          const wall = raycast(ctx.world, from.x, from.y, from.z, tx - from.x, ty - from.y, tz - from.z, 1.002);
          if (wall && Math.abs(wall.t - 1) * length < 0.08) ctx.fx.impact(tx, ty, tz, wall.axis, wall.sign, wall.box.surface);
        }
        ctx.audio.shot(spec.sound, from);
      }
    },
    get: (id) => remotes.get(id),
    at: (id, tick) => {
      const remote = remotes.get(id);
      return remote ? sample(remote, tick) : null;
    },
    targets: (tick) => {
      const list: ShotTarget[] = [];
      for (const remote of remotes.values()) {
        const shown = sample(remote, tick);
        if (!shown || !alive(remote.id, shown.life)) continue;
        const pose: Pose = { x: shown.x, y: shown.y, z: shown.z, duck: shown.duck };
        list.push({ id: remote.id, pose });
      }
      return list;
    },
    attach: (assets) => {
      for (const remote of remotes.values()) {
        if (remote.body) continue;
        remote.body = createBody(assets, remote.team, ctx.faces.feed(remote.id));
        remote.body.root.visible = false;
        ctx.scene.add(remote.body.root);
      }
    },
    update: (renderTick, dt, camera) => {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection);
      order.length = 0;
      for (const remote of remotes.values()) {
        const body = remote.body;
        if (!body) continue;
        const shown = sample(remote, renderTick);
        const player = ctx.ledger.players.get(remote.id);
        if (!shown || !player || player.left || player.life === 0) {
          body.root.visible = false;
          continue;
        }
        const living = player.alive && player.life === shown.life;
        if (!living && player.life !== shown.life) {
          body.root.visible = false;
          continue;
        }
        remote.shown = shown;
        sphere.center.set(shown.x, shown.y + 0.9, shown.z);
        const slot = slots[order.length];
        if (!slot) continue;
        slot.remote = remote;
        slot.distance = camera.position.distanceTo(sphere.center);
        slot.seen = frustum.intersectsSphere(sphere);
        order.push(slot);
      }
      order.sort((a, b) => Number(b.seen) - Number(a.seen) || a.distance - b.distance);
      const top = ctx.compact ? 1 : 0;
      let topCount = 0;
      for (const { remote, distance, seen } of order) {
        const body = remote.body;
        const shown = remote.shown;
        const player = ctx.ledger.players.get(remote.id);
        if (!body || !shown || !player) continue;
        const living = player.alive && player.life === shown.life;
        body.root.visible = true;
        let lod = Math.max(top, lodForDistance(distance, remote.lod));
        if (lod === top && seen) {
          topCount += 1;
          if (topCount > (ctx.compact ? TOP_LOD_LIMIT.phone : TOP_LOD_LIMIT.desktop)) lod = top + 1;
        }
        remote.lod = lod;
        const appeared = seen && !remote.seen;
        remote.seen = seen;
        remote.animateIn -= dt;
        const animate = appeared || (remote.animateIn <= 0 && (seen || remote.animateIn < -0.5));
        if (animate) {
          const interval = seen ? animationInterval(distance, ctx.compact) : 0.6;
          remote.animateIn = remote.animateIn > -interval && !appeared ? remote.animateIn + interval : interval;
        }
        const speed = Math.hypot(shown.vx, shown.vz);
        const sprinting = (shown.flags & STATE_FLAGS.sprinting) !== 0;
        const grounded = (shown.flags & STATE_FLAGS.grounded) !== 0;
        const reloading = (shown.flags & STATE_FLAGS.reloading) !== 0;
        const reload = reloading && shown.reloadEnd ? 1 - (shown.reloadEnd - renderTick) / weaponIn(shown.slot).reloadTicks : undefined;
        const freeLook = (shown.flags & STATE_FLAGS.third) !== 0 && !(shown.flags & STATE_FLAGS.aiming) && shown.k - remote.firedAt > 18;
        body.pose({ reload, empty: shown.empty, freeLook, x: shown.x, y: shown.y, z: shown.z, vx: shown.vx, vz: shown.vz, yaw: toRadians(shown.yaw), pitch: toRadians(shown.pitch), duck: shown.duck, grounded, sprinting, slot: shown.slot, reloading, alive: living }, { lod, animate, seen, focus: camera.position }, dt);
        if (living && grounded && speed > 2.6 && (shown.flags & STATE_FLAGS.walking) === 0 && (shown.flags & STATE_FLAGS.crouched) === 0) {
          remote.stride += speed * dt;
          if (remote.stride > 2.6) {
            remote.stride = 0;
            ctx.audio.step('concrete', { x: shown.x, y: shown.y, z: shown.z }, sprinting ? 1.45 : 1);
          }
        }
      }
    },
    list: () => [...remotes.values()],
    dispose: () => {
      for (const remote of remotes.values()) {
        remote.body?.dispose();
        remote.body = null;
      }
      remotes.clear();
    },
  };
}

export function eyeOf(snapshot: Snapshot): { x: number; y: number; z: number } {
  return { x: snapshot.x, y: snapshot.y + eyeHeight(snapshot.duck), z: snapshot.z };
}
