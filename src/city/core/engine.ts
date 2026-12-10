import { PerspectiveCamera, Scene } from 'three';
import type { FaceInput } from '../../race/faces';
import { createOwned, disposeOwned } from '../../race/visuals';
import { createNet } from '../net/net';
import type { CityPacket } from '../packets';
import { createEffects } from '../render/fx';
import { createPipeline } from '../render/renderer';
import { createTextures } from '../render/textures';
import { resetShared, shared } from '../render/uniforms';
import { SYSTEMS } from '../systems';
import { createMap } from '../world/map';
import { createDamage } from './damage';
import { nullServices } from './defaults';
import { createEconomy } from './economy';
import { createEventBus } from './events';
import { createHud, type HudStores } from './hud';
import { createHudSystem } from './hudsystem';
import { createInput } from './input';
import { createInteract } from './interact';
import { createSettingsStore } from './settings';
import { createStore, type Store } from './store';
import type { CityPerson, Clock, GameContext, HudState, ServiceName, Services, System, UiState } from './types';

const RATE_WINDOW_MS = 1000;
const READY_TIMEOUT_MS = 25000;
const ERROR_LOG_EVERY_MS = 5000;

export interface EngineOptions {
  roomId: string;
  canvas: HTMLCanvasElement;
  root: HTMLElement;
  compact: boolean;
  me: () => CityPerson;
  faces: () => Record<string, FaceInput>;
  send: (packet: CityPacket) => void;
  subscribe: (listener: (packet: CityPacket) => void) => () => void;
}

export interface LoadingState {
  progress: number;
  label: string;
}

export interface Engine {
  ctx: GameContext;
  stores: HudStores;
  ready: Promise<void>;
  loading: Store<LoadingState>;
  dispose: () => void;
}

const INITIAL_HUD: HudState = {
  hp: 100,
  armor: 0,
  down: false,
  respawnIn: 0,
  knockedBy: '',
  inCar: false,
  speed: 0,
  prompt: null,
  scores: [],
  weapon: { id: 'pistol', label: 'Pistol', ammo: 0, clip: 0, reserve: 0 },
  wanted: 0,
  evade: -1,
  interior: null,
  hour: 18,
};

export function startEngine(options: EngineOptions): Engine | null {
  const { canvas, root } = options;
  const scene = new Scene();
  const camera = new PerspectiveCamera(68, 1, 0.25, 1400);
  const settings = createSettingsStore();
  const pipeline = createPipeline(canvas, scene, camera, settings.get().quality);
  if (!pipeline) return null;
  resetShared();
  const owned = createOwned();
  const textures = createTextures(owned, pipeline.renderer);
  const input = createInput(canvas, root);
  const disposers: (() => void)[] = [];
  const exposed: Record<string, unknown> = {};
  const clock: Clock = { now: performance.now(), elapsed: 0, dt: 0, frame: 0 };
  const ui = createStore<UiState>({ ready: false, locked: false, paused: false, settingsOpen: false, scoresOpen: false, tabHeld: false });
  const hudState = createStore<HudState>(INITIAL_HUD);
  const events = createEventBus();
  const interact = createInteract();
  const services = nullServices();
  const net = createNet({ myId: () => options.me().id, send: options.send, subscribe: options.subscribe });
  const fx = createEffects(owned, scene, textures);
  let context: GameContext | null = null;
  const getContext = (): GameContext => {
    if (!context) throw new Error('city context is not ready');
    return context;
  };
  const damage = createDamage(getContext);
  const hud = createHud(() => {
    const state = getContext().player.state;
    return { x: state.x, y: state.y, z: state.z, yaw: state.yaw };
  });
  const map = createMap(getContext);
  const economy = createEconomy(getContext);
  const ctx: GameContext = {
    ...services,
    fx,
    roomId: options.roomId,
    me: options.me,
    faces: options.faces,
    three: { scene, camera, renderer: pipeline.renderer, onQuality: pipeline.onLevel },
    owned,
    textures,
    root,
    clock,
    settings,
    ui,
    hudState,
    events,
    input,
    net,
    damage,
    hud: hud.service,
    interact,
    map,
    economy,
    compact: options.compact,
    provide: <K extends ServiceName>(name: K, service: Services[K]) => {
      (ctx as unknown as Record<string, unknown>)[name] = service;
    },
    onDispose: (cleanup) => {
      disposers.push(cleanup);
    },
    expose: (name, value) => {
      exposed[name] = value;
    },
    attach: (object) => {
      scene.add(object);
    },
  };
  context = ctx;
  damage.start();
  input.setLockListener((locked) => {
    ui.patch({ locked });
  });

  const systems: System[] = [...SYSTEMS.map((factory) => factory()), createHudSystem(hud.stores, interact.refresh)];
  const lastError = new Map<string, number>();
  const report = (system: System, phase: string, error: unknown): void => {
    const now = performance.now();
    const key = `${system.name}:${phase}`;
    if (now - (lastError.get(key) ?? -Infinity) > ERROR_LOG_EVERY_MS) {
      lastError.set(key, now);
      console.error(`city system ${system.name} failed in ${phase}`, error);
    }
  };
  const guard = (system: System, phase: string, run: () => void): void => {
    try {
      run();
    } catch (error) {
      report(system, phase, error);
    }
  };
  const profile = import.meta.env.DEV ? { frames: 0, render: 0, spent: systems.map(() => [0, 0]) } : null;
  const step = (late: boolean, dt: number): void => {
    for (let index = 0; index < systems.length; index++) {
      const system = systems[index];
      if (!system || !(late ? system.lateUpdate : system.update)) continue;
      const began = profile ? performance.now() : 0;
      try {
        if (late) system.lateUpdate?.(dt);
        else system.update?.(dt);
      } catch (error) {
        report(system, late ? 'lateUpdate' : 'update', error);
      }
      const slot = profile?.spent[index];
      if (slot) slot[late ? 1 : 0] = (slot[late ? 1 : 0] ?? 0) + performance.now() - began;
    }
  };

  const loading = createStore<LoadingState>({ progress: 0.04, label: 'Building the city' });
  const pending: Promise<void>[] = [];
  let loaded = 0;
  for (const system of systems) {
    guard(system, 'init', () => {
      const result = system.init(ctx);
      if (result instanceof Promise)
        pending.push(
          result
            .catch((error: unknown) => console.error(`city system ${system.name} failed to load`, error))
            .finally(() => {
              loaded += 1;
              loading.set({
                progress: 0.08 + (0.74 * loaded) / Math.max(1, pending.length),
                label: loaded >= pending.length ? 'Warming up the graphics' : 'Building the city',
              });
            }),
        );
    });
  }

  let stopped = false;
  let frame = 0;
  let last = performance.now();
  let ticks = 0;
  let ticksSince = last;
  let divisor = 1;
  let skipped = 0;
  let resolveReady: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });

  const draw = (now: number): void => {
    frame = requestAnimationFrame(draw);
    ticks += 1;
    if (now - ticksSince >= RATE_WINDOW_MS) {
      const hz = (ticks * 1000) / (now - ticksSince);
      divisor = hz >= 105 ? Math.max(1, Math.floor(hz / 60 + 0.2)) : 1;
      ticks = 0;
      ticksSince = now;
    }
    skipped += 1;
    if (skipped < divisor) return;
    skipped = 0;
    const interval = now - last;
    pipeline.measure(now, interval);
    const dt = Math.min(0.5, interval / 1000);
    last = now;
    clock.now = now;
    clock.dt = dt;
    clock.elapsed += dt;
    clock.frame += 1;
    shared.uTime.value = clock.elapsed;
    step(false, dt);
    step(true, dt);
    fx.update(dt);
    pipeline.setBloom(0.14 + ctx.env.night * 0.2);
    const renderAt = profile ? performance.now() : 0;
    pipeline.render();
    if (profile) {
      profile.render += performance.now() - renderAt;
      profile.frames += 1;
    }
    input.endFrame();
    if (clock.frame === 1) {
      timings.firstFrame = Math.round(performance.now() - bootAt);
      timings.programs = pipeline.renderer.info.programs?.length ?? 0;
      ui.patch({ ready: true });
      loading.set({ progress: 1, label: 'Ready' });
      resolveReady();
    }
  };

  const timeout = new Promise<void>((resolve) => {
    window.setTimeout(resolve, READY_TIMEOUT_MS);
  });
  const bootAt = performance.now();
  const timings: Record<string, number> = {};
  void Promise.race([Promise.all(pending), timeout])
    .then(async () => {
      timings.assets = Math.round(performance.now() - bootAt);
      if (stopped) return;
      loading.set({ progress: Math.max(loading.get().progress, 0.84), label: 'Warming up the graphics' });
      ctx.camera.place();
      await pipeline.renderer.compileAsync(scene, camera).catch(() => undefined);
      timings.shaders = Math.round(performance.now() - bootAt);
      loading.set({ progress: 0.96, label: 'Almost there' });
    })
    .then(() => {
      if (stopped) return;
      last = performance.now() - 20;
      frame = requestAnimationFrame(draw);
    });

  disposers.push(
    settings.subscribe(() => {
      pipeline.setQuality(settings.get().quality);
    }),
  );
  const resizeObserver = new ResizeObserver(() => {
    pipeline.resize();
  });
  resizeObserver.observe(canvas);

  if (import.meta.env.DEV) {
    const hook: Record<string, unknown> = {
      ctx,
      frames: () => clock.frame,
      info: () => ({ ...pipeline.renderer.info.render, pixelRatio: pipeline.pixelRatio, quality: pipeline.level }),
      systems: () => systems.map((system) => system.name),
      timings: () => ({ ...timings }),
      profile: () => {
        if (!profile) return null;
        const frames = Math.max(1, profile.frames);
        const round = (value: number): number => Math.round((value / frames) * 100) / 100;
        const result: Record<string, number> = { frames: profile.frames, render: round(profile.render) };
        for (const [index, system] of systems.entries()) {
          const [update = 0, late = 0] = profile.spent[index] ?? [];
          result[system.name] = round(update + late);
        }
        profile.frames = 0;
        profile.render = 0;
        for (const slot of profile.spent) slot.fill(0);
        return result;
      },
      setHour: (hour: number | null) => {
        ctx.env.setHour(hour);
      },
    };
    (window as unknown as { __city?: unknown }).__city = new Proxy(hook, {
      get: (target, key: string) => (key in target ? target[key] : exposed[key]),
      has: (target, key: string) => key in target || key in exposed,
    });
  }

  return {
    ctx,
    stores: hud.stores,
    ready,
    loading,
    dispose: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      for (const system of [...systems].reverse()) if (system.dispose) guard(system, 'dispose', () => system.dispose?.());
      for (const cleanup of disposers) cleanup();
      damage.dispose();
      net.dispose();
      input.dispose();
      resizeObserver.disconnect();
      if (import.meta.env.DEV) delete (window as unknown as { __city?: unknown }).__city;
      disposeOwned(owned);
      pipeline.dispose();
    },
  };
}
