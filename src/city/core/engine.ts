import { translate } from '../../language';
import { isBotId } from '../bots/roster';
import { createBots } from '../bots/host';
import { loadNavigation } from '../bots/load';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import type { FaceInput } from '../../race/faces';
import { createOwned, disposeOwned } from '../../race/visuals';
import { underfoot } from '../audio/harbor';
import { createGameAudio } from '../audio';
import type { Session } from '../match/session';
import { createBody, type Body } from '../player/body';
import { loadCharacters, type CharacterAssets } from '../player/characters';
import { createFaces } from '../player/faces';
import { createLocalPlayer, type LocalPlayer } from '../player/local';
import { lookOf, looksOf } from '../match/rules';
import { createRemotes } from '../player/remotes';
import { createViewmodel } from '../player/viewmodel';
import { createEnvironment } from '../render/environment';
import { createEffects } from '../render/fx';
import { createPipeline, QUALITY } from '../render/renderer';
import { createCollision, raycast } from '../sim/collision';
import { inaccuracy, recoilAt } from '../sim/combat';
import { traceBody } from '../sim/hitboxes';
import { isHeld } from '../sim/input';
import { eyeHeight } from '../sim/movement';
import { BLEND_TICKS } from '../sim/shoulder';
import { INTERP_TICKS, MAX_CATCH_UP } from '../sim/tick';
import { directionOf, fromRadians, toRadians, TURN } from '../sim/trig';
import { weaponIn } from '../weapons/specs';
import { buildMap } from '../world/build';
import { SALTWORKS } from '../world/saltworks';
import { createCameraRigs, type ViewMode } from './camera';
import type { GameContext } from './context';
import { createHudStore, type HudState } from './hud';
import { createFrameClock } from './pacing';
import { createInput, type InputDriver } from './input';
import type { CitySettings } from './settings';
import type { Store } from './store';

export interface EngineOptions {
  session: Session;
  canvas: HTMLCanvasElement;
  compact: boolean;
  faces: () => Record<string, FaceInput>;
  settings: Store<CitySettings>;
  onProgress: (fraction: number, label: string) => void;
}

export interface Engine {
  ready: Promise<void>;
  hud: Store<HudState>;
  input: InputDriver;
  dispose: () => void;
}

interface FrameStats {
  intervals: Float32Array;
  cpu: Float32Array;
  bodies: Float32Array;
  faces: Float32Array;
  count: number;
}

const HUD_EVERY_MS = 60;
const STATE_EVERY_TICKS = 3;
const DEAD_STATE_EVERY_TICKS = 12;
const RADIANS_PER_TURN = (Math.PI * 2) / TURN;
const STATS_SIZE = 900;

function percentile(values: Float32Array, count: number, fraction: number): number {
  const list = Array.from(values.subarray(0, count)).sort((a, b) => a - b);
  return list[Math.min(list.length - 1, Math.floor(list.length * fraction))] ?? 0;
}

export function startEngine(options: EngineOptions): Engine | null {
  const teardown: (() => void)[] = [];
  try {
    return buildEngine(options, teardown);
  } catch (error) {
    release(teardown);
    console.error('city engine failed to start', error);
    return null;
  }
}

function release(teardown: (() => void)[]): void {
  for (const step of teardown.splice(0).reverse()) {
    try {
      step();
    } catch (error) {
      console.error('city cleanup failed', error);
    }
  }
}

function buildEngine(options: EngineOptions, teardown: (() => void)[]): Engine | null {
  const { session, canvas, compact, settings } = options;
  const config = session.store.get().config;
  if (!config) return null;
  const scene = new Scene();
  const camera = new PerspectiveCamera(settings.get().fov, 1, 0.05, 600);
  const pipeline = createPipeline(canvas, scene, camera, settings.get, compact);
  if (!pipeline) return null;
  teardown.push(() => {
    pipeline.dispose();
  });
  const owned = createOwned();
  teardown.push(() => {
    disposeOwned(owned);
  });
  const hud = createHudStore();
  const input = createInput(canvas, settings);
  teardown.push(input.dispose);
  const map = SALTWORKS;
  const world = createCollision(map.boxes, map.floor);
  const environment = createEnvironment(scene);
  teardown.push(environment.dispose);
  const mapLoad = new AbortController();
  teardown.push(() => mapLoad.abort());
  const fx = createEffects(owned, scene, compact);
  const audio = createGameAudio(compact);
  teardown.push(audio.dispose);
  const faces = createFaces(session.myId, compact);
  teardown.push(faces.dispose);
  const loading = new AbortController();
  teardown.push(() => {
    loading.abort();
  });
  let characters: CharacterAssets | null = null;
  let localBody: Body | null = null;
  teardown.push(() => {
    localBody?.dispose();
    localBody = null;
    characters?.dispose();
    characters = null;
  });
  const viewmodel = createViewmodel(owned, 1);
  teardown.push(() => {
    scene.clear();
    viewmodel.scene.clear();
  });
  const rigs = createCameraRigs();
  let viewMode: ViewMode = 'first';
  let tick = 0;
  let started = false;

  const ctx: GameContext = {
    session,
    get config() {
      return session.store.get().config ?? config;
    },
    get ledger() {
      const current = session.ledger();
      if (!current) throw new Error('city match has no ledger');
      return current;
    },
    myId: session.myId,
    map,
    world,
    scene,
    camera,
    owned,
    fx,
    audio,
    faces,
    input,
    hud,
    compact,
    faceInputs: options.faces,
    characters: () => characters,
    tick: () => tick,
    live: () => session.store.get().phase === 'live',
  };
  const remotes = createRemotes(ctx);
  teardown.push(remotes.dispose);
  const actors = new Map<string, LocalPlayer>();
  const local = createLocalPlayer(ctx, remotes, actors);
  let bots: ReturnType<typeof createBots> | null = null;
  teardown.push(() => {
    for (const player of actors.values()) player.dispose();
  });
  teardown.push(
    session.net.on('st', (packet) => {
      if (!session.ledger()) return;
      remotes.onState(packet);
      if (bots && packet.s?.length && packet.m === ctx.config.match) {
        const last = remotes.get(packet.id)?.snapshots.at(-1);
        if (last?.k === packet.k) bots.hear(packet.id, last, tick);
      }
    }),
    session.onHit((shooter, hit, origin, direction) => {
      if (!session.ledger()) return;
      local.receiveHit(shooter, hit, origin, direction);
      if (hit.to !== ctx.myId) actors.get(hit.to)?.receiveHit(shooter, hit, origin, direction);
    }),
    input.onLock((locked) => {
      hud.patch({ locked });
    }),
    input.onScores((open) => {
      hud.patch({ scoresHeld: open });
    }),
    pipeline.onLevel((level) => {
      environment.setShadows(QUALITY[level].shadowSize);
    }),
    settings.subscribe(() => {
      pipeline.setQuality(settings.get().quality);
    }),
  );

  const stats: FrameStats = { intervals: new Float32Array(STATS_SIZE), cpu: new Float32Array(STATS_SIZE), bodies: new Float32Array(STATS_SIZE), faces: new Float32Array(STATS_SIZE), count: 0 };

  let statsCursor = 0;
  let frame = 0;
  let stopped = false;
  const frameInterval = createFrameClock();
  let simulationMs = 0;
  let hudAt = 0;
  let punchPitch = 0;
  let punchYaw = 0;
  let lastLookYaw = input.look.yaw;
  let lastLookPitch = input.look.pitch;
  let aimBlend = 0;
  let seenFeed = 0;
  const listener = new Vector3();
  const forward = new Vector3();
  const aimDirection = { x: 0, y: 0, z: 0 };
  const muzzleNdc = new Vector3();
  const tracerStart = new Vector3();
  let lastShot: { tick: number; muzzle: { x: number; y: number }; tracer: { x: number; y: number } } | null = null;

  const localMuzzle = (): Vector3 => {
    viewmodel.muzzle(muzzleNdc).project(viewmodel.camera);
    tracerStart.set(muzzleNdc.x, muzzleNdc.y, 0).unproject(camera).sub(camera.position).setLength(0.75).add(camera.position);
    if (import.meta.env.DEV && lastShot?.tick !== local.sim.lastShotTick) {
      const rect = canvas.getBoundingClientRect();
      const screen = (ndc: Vector3) => ({ x: rect.left + (1 + ndc.x) * rect.width / 2, y: rect.top + (1 - ndc.y) * rect.height / 2 });
      lastShot = { tick: local.sim.lastShotTick, muzzle: screen(muzzleNdc), tracer: screen(tracerStart.clone().project(camera)) };
    }
    return tracerStart;
  };

  let viewportHeight = 1;
  const resize = (): void => {
    pipeline.resize();
    viewportHeight = Math.max(1, canvas.clientHeight);
    viewmodel.resize(camera.aspect);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  teardown.push(() => {
    observer.disconnect();
  });

  const stepTick = (next: number): void => {
    tick = next;
    const phase = session.store.get().phase;
    const playing = phase === 'countdown' || phase === 'live';
    const live = playing && next >= 0 && next < session.endTick();
    if (playing) local.ensureSpawned(tick);
    const frameInput = input.sample(tick);
    const result = local.step(tick, frameInput, live);
    const sim = local.sim;
    const spec = weaponIn(sim.slot);
    for (const outcome of result.results) {
      const [pitch, yaw] = recoilAt(spec, sim.spray - 1);
      viewmodel.fire(pitch * RADIANS_PER_TURN, -yaw * RADIANS_PER_TURN);
      localBody?.fire();
      audio.shot(spec.sound, null);
      if (sim.viewTicks > 0 && localBody) fx.tracer(localBody.muzzle, outcome, true);
      else fx.tracer(localMuzzle, outcome);
      if (outcome.target) {
        hud.patch({ hitKey: hud.get().hitKey + 1, hitKind: outcome.part === 'head' ? 'head' : 'hit' });
        audio.marker(outcome.part === 'head' ? 'head' : 'hit');
      } else if (outcome.normalSign !== 0) {
        fx.impact(outcome.x, outcome.y, outcome.z, outcome.normalAxis, outcome.normalSign, outcome.surface);
        audio.impact(outcome.surface === 'metal' ? 'metal' : outcome.surface === 'wood' ? 'wood' : 'concrete', { x: outcome.x, y: outcome.y, z: outcome.z });
      }
    }
    if (result.weapon.dry) audio.mech('dry', null);
    if (result.weapon.reloadStarted) audio.mech('magout', null);
    if (result.weapon.reloaded) audio.mech('magin', null);
    if (result.weapon.switched) audio.mech('switch', null);
    if (result.move.step && sim.alive && local.frame && !isHeld(local.frame, 'walk') && !sim.crouched) audio.step(underfoot(sim), null, sim.sprinting ? 1.45 : 1);
    if (result.move.landed > 3) audio.land(underfoot(sim), null);
    if (bots && playing) {
      if (result.weapon.shots.length) bots.hear(ctx.myId, sim, tick);
      bots.step(tick, live);
    }
    const others = ctx.config.roster.length > ctx.config.bots.length + 1;
    const every = sim.alive ? STATE_EVERY_TICKS : DEAD_STATE_EVERY_TICKS;
    if (others && result.weapon.shots.length === 0 && tick % every === 0 && phase !== 'lobby' && tick <= session.endTick() + 60) session.net.send(local.stateFor(tick));
  };

  const updateHud = (now: number): void => {
    const sim = local.sim;
    const spec = weaponIn(sim.slot);
    const ammo = sim.ammo[sim.slot];
    const end = session.endTick();
    const current = session.ledger();
    if (current) {
      for (const entry of current.feed) {
        if (entry.key <= seenFeed) continue;
        seenFeed = entry.key;
        if (entry.killer === session.myId && entry.victim !== session.myId) {
          hud.patch({ hitKey: hud.get().hitKey + 1, hitKind: 'kill' });
          audio.marker('kill');
        }
      }
    }
    let aimName: string | null = null;
    let aimHead: HudState['aimHead'] = null;
    if (sim.alive) {
      directionOf(fromRadians(input.look.yaw), fromRadians(input.look.pitch), aimDirection);
      const eye = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
      const wall = raycast(world, eye.x, eye.y, eye.z, aimDirection.x, aimDirection.y, aimDirection.z, 80);
      let best = wall ? wall.t : 80;
      for (const target of remotes.targets(tick - INTERP_TICKS)) {
        const hit = traceBody(target.pose, eye.x, eye.y, eye.z, aimDirection.x, aimDirection.y, aimDirection.z, best);
        if (hit) {
          best = hit.t;
          aimName = session.person(target.id).name;
          aimHead = null;
          if (isBotId(target.id)) {
            const { x, y, z, duck } = target.pose;
            const head = new Vector3(x, y + eyeHeight(duck) + 0.22, z).project(camera);
            aimHead = { x: (1 + head.x) * 50, y: (1 - head.y) * 50 };
          }
        }
      }
    }
    hud.patch({
      health: sim.health,
      alive: sim.alive,
      respawnIn: sim.alive ? 0 : Math.max(0, (local.deathTick + 90 - tick) / 60),
      killer: local.killer,
      slot: sim.slot,
      weapon: spec.name,
      mag: ammo.mag,
      reserve: ammo.reserve,
      reloading: sim.reloadUntil > 0,
      spread: local.frame ? inaccuracy(sim, spec, local.aiming, isHeld(local.frame, 'walk')) : 0,
      aimName,
      aimHead,
      countdown: tick < 0 ? Math.ceil(-tick / 60) : 0,
      timeLeft: Number.isFinite(end) ? Math.max(0, Math.ceil((end - Math.max(0, tick)) / 60)) : 0,
      aiming: local.aiming,
    });
    hudAt = now;
  };

  const draw = (now: number): void => {
    frame = requestAnimationFrame(draw);
    const began = performance.now();
    if (!session.ledger()) return;
    session.advance(now);
    if (!session.ledger()) return;
    const target = session.matchTick(now);
    const whole = Math.floor(target);
    if (!started || whole - tick > MAX_CATCH_UP * 4) tick = whole - 1;
    started = true;
    let steps = 0;
    while (tick < whole && steps < MAX_CATCH_UP) {
      stepTick(tick + 1);
      steps += 1;
    }
    const interval = frameInterval(now, settings.get().fastFrames);
    if (!interval) {
      simulationMs += performance.now() - began;
      return;
    }
    const dt = Math.min(0.1, interval / 1000);
    pipeline.measure(now, interval);
    const alpha = Math.max(0, Math.min(1, target - tick));
    const sim = local.sim;
    const prev = local.prev;
    const x = prev.x + (sim.x - prev.x) * alpha;
    const y = prev.y + (sim.y - prev.y) * alpha;
    const z = prev.z + (sim.z - prev.z) * alpha;
    const duck = prev.duck + (sim.duck - prev.duck) * alpha;
    const spec = weaponIn(sim.slot);
    const firing = tick - sim.lastShotTick < spec.recoveryTicks && sim.spray > 0;
    const [kickPitch, kickYaw] = firing ? recoilAt(spec, sim.spray - 1) : [0, 0];
    const rate = Math.min(1, dt * (firing ? 30 : 9));
    punchPitch += (kickPitch * RADIANS_PER_TURN * 0.45 - punchPitch) * rate;
    punchYaw += (-kickYaw * RADIANS_PER_TURN * 0.45 - punchYaw) * rate;
    aimBlend += ((local.aiming ? 1 : 0) - aimBlend) * Math.min(1, dt * 14);
    const firstFov = settings.get().fov / (1 + (spec.aimZoom - 1) * aimBlend);
    const blend = (prev.viewTicks + (sim.viewTicks - prev.viewTicks) * alpha) / BLEND_TICKS;
    const zoom = (prev.zoomTicks + (sim.zoomTicks - prev.zoomTicks) * alpha) / BLEND_TICKS;
    const fov = firstFov + (65 - 15 * zoom - firstFov) * blend;
    viewMode = blend > 0 ? 'third' : 'first';
    rigs[viewMode].place(camera, {
      x,
      y: y + eyeHeight(duck),
      z,
      feetY: y,
      world,
      reach: prev.reach + (sim.reach - prev.reach) * alpha,
      zoom,
      clip: (ox, oy, oz, dx, dy, dz, max) => raycast(world, ox, oy, oz, dx, dy, dz, max)?.t ?? max,
      yaw: input.look.yaw,
      pitch: input.look.pitch,
      punchPitch,
      punchYaw,
      fov,
      alive: sim.alive,
      dt,
    });
    camera.updateMatrixWorld();
    const renderTick = tick + alpha - INTERP_TICKS;
    const bodiesAt = performance.now();
    remotes.update(renderTick, dt, camera);
    const reload = sim.reloadUntil > 0 ? 1 - (sim.reloadUntil - tick - alpha) / spec.reloadTicks : -1;
    if (localBody) {
      const dead = !sim.alive && sim.life > 0;
      const visible = dead || (blend > 0 && Math.hypot(camera.position.x - x, camera.position.y - y - eyeHeight(duck), camera.position.z - z) > 0.62);
      localBody.root.visible = visible;
      localBody.pose({
        x, y, z, vx: sim.vx, vz: sim.vz, yaw: toRadians(sim.yaw), pitch: toRadians(sim.pitch), duck,
        reload, empty: sim.ammo[sim.slot].mag === 0, grounded: sim.grounded, sprinting: sim.sprinting, slot: sim.slot, reloading: sim.reloadUntil > 0, alive: !dead,
        freeLook: viewMode === 'third' && !local.aiming && tick - sim.lastShotTick > 18 && !input.held('fire'),
      }, { lod: compact ? 1 : 0, animate: visible, seen: visible, focus: null }, dt);
    }
    const bodiesMs = performance.now() - bodiesAt;
    const speed = Math.hypot(sim.vx, sim.vz);
    const equip = tick < sim.switchUntil ? 1 - (sim.switchUntil - tick - alpha) / spec.equipTicks : -1;
    viewmodel.update({
      slot: sim.slot,
      dt,
      speed,
      grounded: sim.grounded,
      sprinting: sim.sprinting,
      turnX: (input.look.yaw - lastLookYaw) / Math.max(dt, 0.001),
      turnY: (input.look.pitch - lastLookPitch) / Math.max(dt, 0.001),
      aiming: aimBlend,
      reload,
      empty: sim.ammo[sim.slot].mag === 0,
      equip,
      alive: sim.alive,
    });
    lastLookYaw = input.look.yaw;
    lastLookPitch = input.look.pitch;
    fx.update(dt, camera, viewportHeight);
    const facesAt = performance.now();
    const shareFace = ctx.config.roster.length > ctx.config.bots.length + 1;
    faces.update(dt, options.faces(), shareFace || viewMode === 'third', (id) => {
      if (id === session.myId) return localBody?.root.visible ? camera.position.distanceTo(localBody.root.position) : null;
      const remote = remotes.get(id);
      if (!remote?.shown || !remote.body?.root.visible || !remote.seen) return null;
      const distance = Math.hypot(remote.shown.x - camera.position.x, remote.shown.y + 1.6 - camera.position.y, remote.shown.z - camera.position.z);
      return distance < 60 ? distance : null;
    });
    const facesMs = performance.now() - facesAt;
    camera.getWorldDirection(forward);
    listener.copy(camera.position);
    const audioSettings = settings.get();
    audio.frame(listener, forward, audioSettings.muted ? 0 : audioSettings.volume, sim);
    pipeline.render(sim.alive && blend < 0.2 ? viewmodel : null);
    if (now - hudAt > HUD_EVERY_MS) updateHud(now);
    const cpu = simulationMs + performance.now() - began;
    simulationMs = 0;
    stats.intervals[statsCursor] = interval;
    stats.cpu[statsCursor] = cpu;
    stats.bodies[statsCursor] = bodiesMs;
    stats.faces[statsCursor] = facesMs;
    statsCursor = (statsCursor + 1) % STATS_SIZE;
    stats.count = Math.min(STATS_SIZE, stats.count + 1);
  };

  const ready = (async () => {
    await buildMap(owned, scene, pipeline.renderer, compact, mapLoad.signal, (fraction, label) => {
      if (!stopped) options.onProgress(0.05 + ((fraction - 0.12) / 0.57) * 0.45, label);
    }, pipeline);
    if (stopped) return;
    if (config.host === ctx.myId && config.bots.length) {
      options.onProgress(0.5, translate('Planning bot routes'));
      const routes = await loadNavigation(world);
      if (stopped) return;
      bots = createBots(ctx, routes, remotes, actors);
    }
    options.onProgress(0.5, translate('Loading the players'));
    const assets = await loadCharacters(
      pipeline.renderer,
      compact,
      looksOf(config),
      lookOf(config, session.myId),
      (fraction) => {
        if (!stopped) options.onProgress(0.5 + fraction * 0.2, translate('Loading the players'));
      },
      loading.signal,
    );
    if (stopped) {
      assets.dispose();
      return;
    }
    characters = assets;
    viewmodel.attach(assets.gear);
    fx.attach(world, assets.gear.burst);
    remotes.attach(assets);
    localBody = createBody(assets, lookOf(config, session.myId), faces.feed(session.myId));
    localBody.root.visible = false;
    scene.add(localBody.root);
    resize();
    camera.position.set(0, 2, 0);
    options.onProgress(0.74, translate('Warming up the graphics'));
    await pipeline.renderer.compileAsync(scene, camera).catch(() => undefined);
    if (stopped) return;
    await pipeline.renderer.compileAsync(viewmodel.scene, viewmodel.camera).catch(() => undefined);
    if (stopped) return;
    environment.setShadows(QUALITY[pipeline.level].shadowSize);
    pipeline.render(viewmodel);
    options.onProgress(0.85, translate('Tuning the sound'));
    await audio.warm(compact ? 2500 : 1500);
    if (stopped) return;
    frame = requestAnimationFrame(draw);
    options.onProgress(1, translate('Ready'));
  })();

  if (import.meta.env.DEV) {
    const hook = {
      view: () => ({ mode: viewMode, position: camera.position.toArray(), fov: camera.fov, reach: local.sim.reach, aiming: local.aiming }),
      toggleView: () => input.tap('view'),
      gear: () => {
        const { sim } = local;
        return { reloadUntil: sim.reloadUntil, equipUntil: sim.switchUntil, lastShot: sim.lastShotTick, empty: sim.ammo[sim.slot].mag === 0 };
      },
      bots: () => bots?.list() ?? session.store.get().bots.map((bot) => {
        const shown = remotes.get(bot.id)?.shown;
        return { ...bot, x: shown?.x ?? null, y: shown?.y ?? null, z: shown?.z ?? null, health: null, target: null, state: 'remote' };
      }),
      tick: () => tick,
      lastShot: () => lastShot,
      phase: () => session.store.get().phase,
      me: () => {
        const sim = local.sim;
        return { x: sim.x, y: sim.y, z: sim.z, yaw: sim.yaw, pitch: sim.pitch, health: sim.health, alive: sim.alive, life: sim.life, slot: sim.slot, mag: sim.ammo[sim.slot].mag, crouched: sim.crouched, speed: Math.hypot(sim.vx, sim.vz), sprinting: sim.sprinting, sprintOutUntil: sim.sprintOutUntil };
      },
      remotes: () =>
        remotes.list().map((remote) => ({ id: remote.id, x: remote.shown?.x ?? null, y: remote.shown?.y ?? null, z: remote.shown?.z ?? null, life: remote.shown?.life ?? 0, visible: remote.body?.root.visible ?? false })),
      scores: () => session.ledger()?.rows() ?? [],
      feed: () => [...(session.ledger()?.feed ?? [])],
      aimAt: (tx: number, ty: number, tz: number) => {
        const eyeY = local.sim.y + eyeHeight(local.sim.duck);
        const dx = tx - local.sim.x;
        const dy = ty - eyeY;
        const dz = tz - local.sim.z;
        input.setView(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
      },
      teleport: (tx: number, ty: number, tz: number) => {
        Object.assign(local.sim, { x: tx, y: ty, z: tz, vx: 0, vy: 0, vz: 0 });
        Object.assign(local.prev, { x: tx, y: ty, z: tz });
      },
      hold: (action: Parameters<InputDriver['setTouch']>[0], down: boolean) => {
        input.setTouch(action, down);
      },
      engage: () => {
        input.setForced(true);
        hud.patch({ locked: true });
      },
      release: () => {
        input.setForced(false);
        hud.patch({ locked: false });
      },
      frames: () => {
        const count = stats.count;
        if (count === 0) return null;
        let interval = 0;
        let cpu = 0;
        let bodies = 0;
        let facesTime = 0;
        for (let index = 0; index < count; index++) {
          interval += stats.intervals[index] ?? 0;
          cpu += stats.cpu[index] ?? 0;
          bodies += stats.bodies[index] ?? 0;
          facesTime += stats.faces[index] ?? 0;
        }
        return {
          count,
          interval: interval / count,
          intervalP50: percentile(stats.intervals, count, 0.5),
          intervalP95: percentile(stats.intervals, count, 0.95),
          cpu: cpu / count,
          cpuP95: percentile(stats.cpu, count, 0.95),
          cpuMax: percentile(stats.cpu, count, 1),
          bodies: bodies / count,
          bodiesP95: percentile(stats.bodies, count, 0.95),
          faces: facesTime / count,
          facesP95: percentile(stats.faces, count, 0.95),
        };
      },
      resetFrames: () => {
        stats.count = 0;
        statsCursor = 0;
      },
      render: () => ({ ...pipeline.renderer.info.render, programs: pipeline.renderer.info.programs?.length ?? 0, quality: pipeline.level, pixelRatio: pipeline.pixelRatio }),
      net: () => session.net.stats(),
      crop: () => faces.myCrop(),
      bodies: () => Object.fromEntries(remotes.list().map((remote) => [remote.id, remote.body ? { ...remote.body.state(), visible: remote.body.root.visible } : null])),
      myBody: () => (localBody ? { ...localBody.state(), visible: localBody.root.visible } : null),
      faces: () => faces.stats(),
      videos: () => faces.videos(),
      memory: () => ({ ...pipeline.renderer.info.memory }),
      characters: () => characters !== null,
      hud: () => hud.get(),
    };
    (window as unknown as { __city?: unknown }).__city = hook;
  }

  return {
    ready,
    hud,
    input,
    dispose: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      if (import.meta.env.DEV) delete (window as unknown as { __city?: unknown }).__city;
      release(teardown);
    },
  };
}
