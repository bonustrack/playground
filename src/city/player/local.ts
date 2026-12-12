import type { GameContext } from '../core/context';
import { FREE_RUN, firstSpawn, rosterSlot } from '../match/rules';
import type { HitClaim } from '../match/ledger';
import { STATE_FLAGS, type CityState, type HitPartName, type Outgoing, type ShotTrace } from '../packets';
import { raycast } from '../sim/collision';
import { refill, stepWeapon, traceShot, type ShotResult, type ShotTarget, type WeaponEvents } from '../sim/combat';
import { traceBodyPart } from '../sim/hitboxes';
import { isHeld, type InputFrame } from '../sim/input';
import { DUCK_TICKS, eyeHeight, stepMovement, type MoveEvents } from '../sim/movement';
import { fireFromShoulder, muzzle, stepCamera } from '../sim/shoulder';
import { hash32, sequence } from '../sim/random';
import { copyPlayerSim, createPlayerSim, type PlayerSim } from '../sim/state';
import { HISTORY_TICKS, INTERP_TICKS } from '../sim/tick';
import { toRadians } from '../sim/trig';
import { damageFor, weaponIn } from '../weapons/specs';
import type { Remotes } from './remotes';

interface HistoryEntry {
  k: number;
  x: number;
  y: number;
  z: number;
  duck: number;
  life: number;
  alive: boolean;
}

export interface TickResult {
  move: MoveEvents;
  weapon: WeaponEvents;
  results: ShotResult[];
}

export interface LocalPlayer {
  sim: PlayerSim;
  prev: PlayerSim;
  frame: InputFrame | null;
  deathTick: number;
  killer: string | null;
  aiming: boolean;
  historyAt: (tick: number) => HistoryEntry | undefined;
  targets: (tick: number) => ShotTarget[];
  step: (tick: number, frame: InputFrame, live: boolean) => TickResult;
  ensureSpawned: (tick: number) => void;
  receiveHit: (shooter: string, hit: HitClaim, origin: readonly [number, number, number], direction: readonly [number, number, number]) => void;
  stateFor: (tick: number) => Outgoing<CityState>;
  dispose: () => void;
}

const HIT_WINDOW = 90;
const HIT_FUTURE = 15;
const PART_SLACK = 0.12;
const MIN_FIRE_TICKS = 6;
const FIRE_SLACK_TICKS = 2;
const SHOOTER_AGE_TICKS = 30;

export function createLocalPlayer(ctx: GameContext, remotes: Remotes, actors: Map<string, LocalPlayer>, id = ctx.myId): LocalPlayer {
  const human = id === ctx.myId;
  const actor = human ? {} : { bot: id };
  const online = (): boolean => ctx.config.roster.length > ctx.config.bots.length + 1;
  const targetsAt = (tick: number): ShotTarget[] => {
    const targets = remotes.targets(tick);
    if (human) return targets;
    const self = targets.findIndex((target) => target.id === id);
    if (self >= 0) targets.splice(self, 1);
    const host = actors.get(ctx.myId);
    const pose = host?.historyAt(tick);
    if (pose?.alive && host?.sim.alive && pose.life === host.sim.life) targets.push({ id: ctx.myId, pose });
    return targets;
  };
  const sim = createPlayerSim();
  const prev = createPlayerSim();
  const history: (HistoryEntry | undefined)[] = Array.from({ length: HISTORY_TICKS });
  const pendingShots: ShotTrace[] = [];
  let sentCrop = '';
  let stateCount = 0;

  const spawnAt = (tick: number, index: number, announce: boolean): void => {
    const spawn = ctx.map.spawns[index] ?? ctx.map.spawns[0];
    if (!spawn) return;
    const life = sim.life + 1;
    Object.assign(sim, createPlayerSim(), {
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: spawn.yaw,
      pitch: 0,
      duck: 0,
      crouched: false,
      grounded: true,
      alive: true,
      health: 100,
      life,
      slot: 1,
      nextFireTick: tick,
      reloadUntil: 0,
      switchUntil: tick + 20,
      shotSeq: 0,
      spray: 0,
      stride: 0,
      airTicks: 0,
    });
    refill(sim);
    copyPlayerSim(sim, prev);
    if (human) {
      ctx.input.setView(toRadians(spawn.yaw), 0);
      ctx.input.setSlot(1);
    }
    local.killer = null;
    pendingShots.length = 0;
    if (!announce) return;
    ctx.ledger.recordSpawn(id, { k: tick, l: life, at: index }, ctx.map.spawns.length);
    if (online()) ctx.session.net.send({ ...actor, t: 'spawn', m: ctx.config.match, k: tick, l: life, at: index });
    if (human) ctx.audio.respawn();
  };

  const chooseSpawn = (tick: number): number => {
    const enemies = targetsAt(tick - INTERP_TICKS);
    const jitter = sequence(hash32(ctx.ledger.config.seed, Math.max(0, rosterSlot(ctx.ledger.config, id)), sim.life, tick));
    let best = 0;
    let bestScore = -Infinity;
    for (const [index, spawn] of ctx.map.spawns.entries()) {
      let nearest = 200;
      for (const enemy of enemies) nearest = Math.min(nearest, Math.hypot(enemy.pose.x - spawn.x, enemy.pose.z - spawn.z));
      const own = Math.hypot(spawn.x - sim.x, spawn.z - sim.z) < 6 ? -40 : 0;
      const score = nearest + own + jitter() * 8;
      if (score > bestScore) {
        best = index;
        bestScore = score;
      }
    }
    return best;
  };

  const die = (tick: number, by: string, byLife: number, seq: number, weapon: number, part: HitPartName | ''): void => {
    if (!sim.alive || tick < 0) return;
    sim.alive = false;
    sim.health = 0;
    local.deathTick = tick;
    local.killer = by || null;
    ctx.ledger.recordDeath(id, { k: tick, l: sim.life, by, bl: byLife, seq, w: weapon, part });
    if (online()) ctx.session.net.send({ ...actor, t: 'die', m: ctx.config.match, k: tick, l: sim.life, by, bl: byLife, seq, w: weapon, part });
  };

  const ensureSpawned = (tick: number): void => {
    if (sim.life === 0) spawnAt(tick, firstSpawn(ctx.ledger.config, id, ctx.map.spawns.length), false);
  };

  const step = (tick: number, frame: InputFrame, live: boolean): TickResult => {
    copyPlayerSim(sim, prev);
    local.frame = frame;
    const frozen = !live;
    const spec = weaponIn(sim.slot);
    const move = stepMovement(ctx.world, sim, frame, spec.speed, frozen);
    const weapon = stepWeapon(sim, frame, tick, ctx.ledger.config.seed, Math.max(0, rosterSlot(ctx.ledger.config, id)), frozen);
    local.aiming = sim.alive && isHeld(frame, 'alt') && sim.reloadUntil === 0;
    stepCamera(ctx.world, sim, frame.view === 1, local.aiming);
    const results: ShotResult[] = [];
    if (weapon.shots.length > 0) {
      const targets = targetsAt(tick - INTERP_TICKS);
      for (const shot of weapon.shots) {
        const result = sim.viewTicks > 0 ? fireFromShoulder(ctx.world, sim, shot, targets) : traceShot(ctx.world, shot, targets);
        results.push(result);
        pendingShots.push([shot.seq, Math.round(result.x * 1000), Math.round(result.y * 1000), Math.round(result.z * 1000), result.target ? 1 : 0]);
        while (pendingShots.length > 4) pendingShots.shift();
        if (ctx.config.roster.length > ctx.config.bots.length + 1) ctx.session.net.send(stateFor(tick));
        if (!result.target || !result.part) continue;
        remotes.get(result.target)?.body?.hit(result.part);
        const target = ctx.ledger.players.get(result.target);
        if (!target) continue;
        const hit = {
          m: ctx.config.match,
          k: tick,
          l: sim.life,
          seq: shot.seq,
          w: shot.slot,
          to: result.target,
          tl: target.life,
          part: result.part,
          o: [Math.round(shot.ox * 1000), Math.round(shot.oy * 1000), Math.round(shot.oz * 1000)] as [number, number, number],
          d: [Math.round(shot.dir.x * 10000), Math.round(shot.dir.y * 10000), Math.round(shot.dir.z * 10000)] as [number, number, number],
        };
        if (!ctx.ledger.recordHit(id, hit)) continue;
        if (online()) ctx.session.net.send({ ...actor, t: 'hit', ...hit });
        actors.get(hit.to)?.receiveHit(id, hit, hit.o, hit.d);
      }
    }
    const index = ((tick % HISTORY_TICKS) + HISTORY_TICKS) % HISTORY_TICKS;
    history[index] = { k: tick, x: sim.x, y: sim.y, z: sim.z, duck: sim.duck, life: sim.life, alive: sim.alive };
    if (sim.alive && sim.y < ctx.map.floor) die(tick, '', 0, 0, 0, '');
    if (!sim.alive && sim.life > 0 && live && tick >= local.deathTick + FREE_RUN.respawnTicks) spawnAt(tick, chooseSpawn(tick), true);
    return { move, weapon, results };
  };

  const lastHits = new Map<string, { life: number; seq: number; k: number }>();

  const showRemoteHit = (hit: HitClaim): void => {
    const shown = remotes.at(hit.to, ctx.tick() - INTERP_TICKS);
    if (!shown || !ctx.ledger.players.get(hit.to)?.alive) return;
    remotes.get(hit.to)?.body?.hit(hit.part);
    ctx.fx.blood(shown.x, shown.y + (hit.part === 'head' ? 1.65 : hit.part === 'body' ? 1.2 : 0.6), shown.z);
  };

  const receiveHit = (shooter: string, hit: HitClaim, origin: readonly [number, number, number], direction: readonly [number, number, number]): void => {
    if (hit.to !== id) {
      if (human) showRemoteHit(hit);
      return;
    }
    const tick = ctx.tick();
    if (!ctx.live() || !sim.alive || hit.tl !== sim.life || hit.k < 0 || hit.k > ctx.session.endTick()) return;
    if (hit.k < tick - HIT_WINDOW || hit.k > tick + HIT_FUTURE) return;
    const previous = lastHits.get(shooter);
    if (previous && previous.life === hit.l && hit.k - previous.k < (hit.seq - previous.seq) * MIN_FIRE_TICKS - FIRE_SLACK_TICKS) return;
    const spec = weaponIn(hit.w === 2 ? 2 : 1);
    const ox = origin[0] / 1000;
    const oy = origin[1] / 1000;
    const oz = origin[2] / 1000;
    const length = Math.hypot(direction[0], direction[1], direction[2]) / 10000;
    if (length < 0.95 || length > 1.05) return;
    const dx = direction[0] / 10000 / length;
    const dy = direction[1] / 10000 / length;
    const dz = direction[2] / 10000 / length;
    const owned = actors.get(shooter);
    const seen = owned ? { ...owned.sim, k: tick } : remotes.at(shooter, hit.k);
    if (!seen || seen.life !== hit.l || Math.abs(seen.k - hit.k) > SHOOTER_AGE_TICKS || seen.slot !== hit.w) return;
    const eye = { x: seen.x, y: seen.y + eyeHeight(seen.duck), z: seen.z };
    const third = 'flags' in seen && (seen.flags & STATE_FLAGS.third) !== 0;
    const expected = third ? muzzle(ctx.world, eye, seen.yaw, seen.pitch, seen.slot) : eye;
    const slack = seen.k === hit.k ? 0.003 : Math.min(0.55, 0.08 + Math.abs(hit.k - seen.k) * 0.12);
    if (Math.hypot(expected.x - ox, expected.y - oy, expected.z - oz) > slack) return;
    if (raycast(ctx.world, eye.x, eye.y, eye.z, ox - eye.x, oy - eye.y, oz - eye.z, 1)) return;
    let distance: number | null = null;
    for (let back = -2; back <= INTERP_TICKS + 30; back++) {
      const entry = history[(((hit.k - back) % HISTORY_TICKS) + HISTORY_TICKS) % HISTORY_TICKS];
      if (!entry || entry.k !== hit.k - back || !entry.alive || entry.life !== sim.life) continue;
      const t = traceBodyPart(entry, hit.part, ox, oy, oz, dx, dy, dz, spec.range, PART_SLACK);
      if (t !== null) {
        distance = t;
        break;
      }
    }
    if (distance === null) return;
    const wall = raycast(ctx.world, ox, oy, oz, dx, dy, dz, distance);
    if (wall && wall.t < distance - 0.002) return;
    lastHits.set(shooter, { life: hit.l, seq: hit.seq, k: hit.k });
    const damage = damageFor(spec, hit.part, distance);
    sim.health = Math.max(0, sim.health - damage);
    if (human) {
      const toShooter = Math.atan2(-(ox - sim.x), -(oz - sim.z));
      ctx.hud.patch({ hurtKey: ctx.hud.get().hurtKey + 1, hurtAngle: toShooter - toRadians(sim.yaw) });
      ctx.audio.hurt();
    }
    if (sim.health <= 0) die(tick, shooter, hit.l, hit.seq, hit.w, hit.part);
  };

  const stateFor = (tick: number): Outgoing<CityState> => {
    stateCount += 1;
    const crop = human ? ctx.faces.myCrop() : null;
    const cropKey = crop ? crop.join(',') : '';
    const sendCrop = crop !== null && (cropKey !== sentCrop || stateCount % 20 === 0);
    if (sendCrop) sentCrop = cropKey;
    const flags =
      (sim.viewTicks > 0 ? STATE_FLAGS.third : 0) |
      (sim.sprinting ? STATE_FLAGS.sprinting : 0) |
      (sim.crouched ? STATE_FLAGS.crouched : 0) |
      (sim.grounded ? STATE_FLAGS.grounded : 0) |
      (local.frame && isHeld(local.frame, 'walk') ? STATE_FLAGS.walking : 0) |
      (local.aiming ? STATE_FLAGS.aiming : 0) |
      (sim.reloadUntil > 0 ? STATE_FLAGS.reloading : 0) |
      (tick < sim.switchUntil ? STATE_FLAGS.switching : 0);
    const shots = pendingShots.splice(0, pendingShots.length);
    return {
      ...actor,
      t: 'st',
      m: ctx.config.match,
      k: tick,
      l: sim.life,
      p: [Math.round(sim.x * 1000), Math.round(sim.y * 1000), Math.round(sim.z * 1000)],
      u: [Math.round(sim.vx * 1000), Math.round(sim.vy * 1000), Math.round(sim.vz * 1000)],
      a: [sim.yaw, sim.pitch],
      f: flags,
      w: sim.slot,
      d: Math.min(DUCK_TICKS, sim.duck),
      ...(sim.reloadUntil > 0 && sim.reloadUntil > tick ? { r: (sim.reloadUntil - tick) * (sim.ammo[sim.slot].mag === 0 ? -1 : 1) } : {}),
      ...(shots.length > 0 ? { s: shots } : {}),
      ...(sendCrop && crop ? { c: crop } : {}),
    };
  };

  const local: LocalPlayer = {
    sim,
    prev,
    frame: null,
    deathTick: -Infinity,
    killer: null,
    aiming: false,
    historyAt: (tick) => {
      const entry = history[((tick % HISTORY_TICKS) + HISTORY_TICKS) % HISTORY_TICKS];
      return entry?.k === tick ? entry : undefined;
    },
    targets: targetsAt,
    step,
    ensureSpawned,
    receiveHit,
    stateFor,
    dispose: () => {
      pendingShots.length = 0;
      lastHits.clear();
      actors.delete(id);
    },
  };
  actors.set(id, local);
  return local;
}
