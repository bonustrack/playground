import { Vector3 } from 'three';
import { runningAudio } from '../../sound';
import { angleDelta } from '../core/math';
import type { AudioService, GameContext, LoopParams, LoopSound, SoundParams, System, SystemFactory, Vec3 } from '../core/types';
import { type Atmosphere, createAtmosphere } from './atmosphere';
import { createLibrary, type Library } from './library';
import { type BusName, createMixer, type Mixer } from './mixer';
import { createEngineVoice, createLoopVoice, createSirenVoice, type EngineVoice, engineKindOf, type LoopVoice } from './motors';
import { createSoundPlayer, ESSENTIAL_SOUNDS, type SoundPlayer, WARM_SOUNDS } from './sounds';
import { airCutoff, attenuation, createSpatial, type Probe } from './space';

const PROBE_EVERY = 0.35;
const OCCLUDE_EVERY = 0.3;
const ENGINE_RANGE = 95;
const SIREN_RANGE = 480;
const SKID_RANGE = 80;
const ERROR_LOG_MS = 5000;

interface LoopShape {
  reference: number;
  range: number;
  rolloff: number;
  send: number;
  gain: number;
}

const SHAPES: Record<LoopSound, LoopShape> = {
  engine: { reference: 4, range: 110, rolloff: 1.1, send: 0.35, gain: 0.45 },
  siren: { reference: 10, range: 520, rolloff: 1, send: 1, gain: 0.9 },
  alarm: { reference: 6, range: 260, rolloff: 1, send: 0.8, gain: 0.7 },
  skid: { reference: 4, range: 90, rolloff: 1.1, send: 0.4, gain: 0.6 },
  ambience: { reference: 6, range: 160, rolloff: 1, send: 0.2, gain: 1 },
  wind: { reference: 6, range: 160, rolloff: 1, send: 0.1, gain: 1 },
  crowd: { reference: 8, range: 120, rolloff: 1, send: 0.3, gain: 1 },
  fire: { reference: 3, range: 70, rolloff: 1.2, send: 0.3, gain: 0.9 },
  rain: { reference: 6, range: 160, rolloff: 1, send: 0.1, gain: 1 },
  rocket: { reference: 5, range: 220, rolloff: 1, send: 0.5, gain: 0.8 },
};

const ROTOR_SHAPE: LoopShape = { reference: 22, range: 650, rolloff: 1, send: 0.7, gain: 1.1 };

interface Running {
  key: string;
  sound: LoopSound;
  params: LoopParams;
  voice: EngineVoice | LoopVoice | null;
  last: number;
  doppler: number;
  occlusion: number;
  occludedAt: number;
  out: number;
  seen: number;
  bus: BusName;
  fresh: boolean;
  boost: number;
}

interface CarSound {
  id: string;
  position: { x: number; y: number; z: number };
  engine: LoopParams;
  siren: LoopParams;
  skid: LoopParams;
  alarm: LoopParams;
  keys: { engine: string; siren: string; skid: string; alarm: string; explicitEngine: string; explicitSiren: string };
  yaw: number;
  speed: number;
  slip: number;
  distance: number;
  frame: number;
}

function bedFor(sound: LoopSound, variant: string | undefined, positional: boolean): { name: string; bus: BusName; boost?: number } {
  const tag = (variant ?? '').toLowerCase();
  const outside = (name: string): { name: string; bus: BusName } => ({ name, bus: positional ? 'sfx' : 'amb' });
  if (sound === 'wind') return tag === 'rotor' ? { name: 'bed.rotor', bus: positional ? 'sfx' : 'amb' } : outside('bed.wind');
  if (sound === 'rain') return outside('bed.rain');
  if (sound === 'fire') return outside('bed.fire');
  if (sound === 'crowd') {
    if (tag === 'club' || tag === 'inside') return { name: 'bed.crowd', bus: 'room', boost: 2.5 };
    return tag === 'panic' ? { name: 'bed.panic', bus: positional ? 'sfx' : 'amb', boost: 1.4 } : outside('bed.crowd');
  }
  if (/traffic|city|street/.test(tag)) return outside('bed.traffic');
  if (/surf|sea|beach|ocean/.test(tag)) return outside('bed.surf');
  if (/night|cricket/.test(tag)) return outside('bed.crickets');
  if (/guns|market|shop|store|bar|diner/.test(tag)) return { name: 'bed.shop', bus: positional ? 'sfx' : 'room' };
  if (/garage|bank|lobby|hall|mall|club|warehouse|station/.test(tag)) return { name: 'bed.hall', bus: positional ? 'sfx' : 'room' };
  return { name: 'bed.room', bus: positional ? 'sfx' : 'room' };
}

export function createAudioSystem(): System {
  let ctx: GameContext;
  let library: Library | null = null;
  let mixer: Mixer | null = null;
  let player: SoundPlayer | null = null;
  let atmosphere: Atmosphere | null = null;
  const spatial = createSpatial();
  let probe: Probe | null = null;
  let probeClock = 0;
  let frame = 0;
  let hidden = typeof document !== 'undefined' && document.hidden;
  let knocked = false;
  let blastUntil = 0;
  let hurtUntil = 0;
  let muffled = 20000;
  let errors = 0;
  let lastError = 0;
  let warmed = 0;
  let wetLevel = 0.5;
  let space = '';
  let modelsWarmed = '';
  let silentFor = 0;
  let sleeping = false;
  let candidateSince = 0;
  let lastSpace = '';
  let lastStars = 0;
  let switchedAt = -10;
  const running = new Map<string, Running>();
  const carSounds = new Map<string, CarSound>();
  const alarms = new Map<string, number>();
  const engineList: CarSound[] = [];
  const sirenList: CarSound[] = [];
  const skidList: CarSound[] = [];
  const cameraForward = new Vector3();
  const cameraUp = new Vector3();
  const unsubscribes: (() => void)[] = [];

  const fail = (error: unknown): void => {
    errors += 1;
    const now = performance.now();
    if (now - lastError > ERROR_LOG_MS) {
      lastError = now;
      console.error('city audio failed', error);
    }
  };

  const guard = (run: () => void): void => {
    try {
      run();
    } catch (error) {
      fail(error);
    }
  };

  const occlusion = (position: Vec3, distance: number): number => {
    if (distance < 3) return 0;
    const hearing = spatial.hearing;
    const inside = ctx.world.isIndoors(position.x, position.z, position.y);
    if (inside !== hearing.indoor) return 0.85;
    if (inside) return spatial.buildingAt(position.x, position.z) === hearing.building ? 0 : 0.9;
    return spatial.blocked(position) ? 0.7 : 0;
  };

  const levels = (): void => {
    if (!mixer) return;
    const settings = ctx.settings.get();
    const volume = settings.muted || hidden ? 0 : Math.max(0, Math.min(1, settings.volume)) ** 2;
    const ambience = Math.max(0, Math.min(1, settings.ambience));
    mixer.setLevels(volume, 0.8 * ambience ** 1.5);
    mixer.setSpatial(settings.spatial === true);
  };

  const ensureMixer = (): Mixer | null => {
    const audio = runningAudio();
    if (!audio) return null;
    if (mixer && mixer.context === audio) return mixer;
    if (mixer) {
      for (const entry of running.values()) {
        entry.voice?.stop();
        entry.voice = null;
      }
      atmosphere?.stop();
      mixer.dispose();
    }
    mixer = createMixer(audio, ctx.compact);
    library?.setRate(audio.sampleRate);
    space = '';
    levels();
    return mixer;
  };

  const startVoice = (entry: Running, live: Mixer): EngineVoice | LoopVoice | null => {
    if (!library) return null;
    const positional = Boolean(entry.params.position);
    if (entry.sound === 'engine') {
      const kind = engineKindOf(entry.params.variant);
      const starting = entry.key === 'engine:me' && entry.fresh;
      const voice = createEngineVoice(live, library, kind, positional, starting ? 0.6 : 0);
      if (voice) entry.fresh = false;
      if (voice && starting) player?.starter(kind);
      return voice;
    }
    if (entry.sound === 'siren') return createSirenVoice(live, 'police', positional);
    if (entry.sound === 'alarm') return createSirenVoice(live, 'alarm', positional);
    if (entry.sound === 'skid' || entry.sound === 'rocket') {
      const buffer = library.get(entry.sound === 'skid' ? 'skid' : 'rocketloop');
      return buffer ? createLoopVoice(live, buffer, 'sfx', positional) : null;
    }
    const bed = bedFor(entry.sound, entry.params.variant, positional);
    entry.bus = bed.bus;
    entry.boost = bed.boost ?? 1;
    const buffer = library.get(bed.name);
    return buffer ? createLoopVoice(live, buffer, bed.bus, positional) : null;
  };

  const driveLoop = (entry: Running, live: Mixer, dt: number): void => {
    const shape = entry.sound === 'wind' && entry.params.variant === 'rotor' ? ROTOR_SHAPE : SHAPES[entry.sound];
    const position = entry.params.position ?? null;
    let gain = (entry.key === 'engine:me' ? 0.5 : shape.gain) * (entry.params.volume ?? 1) * entry.boost;
    let cutoff = 20000;
    let send = shape.send * wetLevel;
    if (position) {
      const distance = spatial.distance(position);
      if (distance > shape.range * 1.05) {
        entry.out += dt;
        if (entry.voice && entry.out > 1.2) {
          entry.voice.stop();
          entry.voice = null;
        }
        entry.last = distance;
        return;
      }
      entry.out = 0;
      const radial = (distance - entry.last) / Math.max(0.001, dt);
      entry.last = distance;
      const target = 343 / (343 + Math.max(-80, Math.min(80, radial)));
      entry.doppler += (target - entry.doppler) * Math.min(1, dt * 4);
      if (ctx.clock.elapsed - entry.occludedAt > OCCLUDE_EVERY) {
        entry.occludedAt = ctx.clock.elapsed + Math.random() * 0.1;
        entry.occlusion = occlusion(position, distance);
      }
      const direct = attenuation(distance, shape.reference, shape.range, shape.rolloff);
      gain *= direct * (1 - 0.6 * entry.occlusion);
      cutoff = Math.min(airCutoff(distance), entry.occlusion > 0 ? 650 + 9000 * (1 - entry.occlusion) ** 2 : 20000);
      send = Math.min(2.5, send * (1 + distance / 60) * (1 + entry.occlusion));
    } else entry.doppler = 1;
    if (!entry.voice) {
      if (gain < 0.002) return;
      entry.voice = startVoice(entry, live);
      if (!entry.voice) return;
    }
    if (entry.sound === 'engine') {
      const voice = entry.voice as EngineVoice;
      voice.update({
        gain,
        cutoff,
        send,
        position,
        doppler: entry.doppler,
        dt,
        speed: entry.params.speed ?? 0,
        throttle: entry.key === 'engine:me' ? (entry.params.throttle ?? null) : null,
      });
    } else {
      const rate = entry.sound === 'skid' ? 0.85 + Math.min(0.4, Math.abs(entry.params.speed ?? 0) / 60) : 1;
      (entry.voice as LoopVoice).update({ gain, cutoff, send, position, doppler: entry.doppler, dt, rate });
    }
  };

  const stopEntry = (entry: Running): void => {
    entry.voice?.stop();
    entry.voice = null;
    running.delete(entry.key);
  };

  const upsert = (key: string, sound: LoopSound, params: LoopParams): Running => {
    let entry = running.get(key);
    if (entry && entry.sound !== sound) {
      stopEntry(entry);
      entry = undefined;
    }
    if (!entry) {
      entry = {
        key,
        sound,
        params,
        voice: null,
        last: params.position ? spatial.distance(params.position) : 0,
        doppler: 1,
        occlusion: 0,
        occludedAt: -1,
        out: 0,
        seen: frame,
        bus: 'sfx',
        fresh: true,
        boost: 1,
      };
      running.set(key, entry);
    } else {
      if (entry.params.variant !== params.variant && entry.voice && sound !== 'skid') {
        entry.voice.stop();
        entry.voice = null;
        entry.fresh = true;
      }
      entry.params = params;
    }
    entry.seen = frame;
    return entry;
  };

  const carSound = (id: string): CarSound => {
    let found = carSounds.get(id);
    if (!found) {
      const position = { x: 0, y: 0, z: 0 };
      found = {
        id,
        position,
        engine: { position },
        siren: { position },
        skid: { position },
        alarm: { position },
        keys: {
          engine: `~engine:${id}`,
          siren: `~siren:${id}`,
          skid: `~skid:${id}`,
          alarm: `~alarm:${id}`,
          explicitEngine: `engine:${id}`,
          explicitSiren: `siren:${id}`,
        },
        yaw: 0,
        speed: 0,
        slip: 0,
        distance: 0,
        frame: -1,
      };
      carSounds.set(id, found);
    }
    return found;
  };

  const nearest = (a: CarSound, b: CarSound): number => a.distance - b.distance;

  const keep = (
    list: CarSound[],
    limit: number,
    key: (item: CarSound) => string,
    sound: LoopSound,
    params: (item: CarSound) => LoopParams,
  ): void => {
    for (const item of list) if (running.get(key(item))?.voice) item.distance *= 0.8;
    list.sort(nearest);
    for (let index = 0; index < list.length && index < limit; index++) {
      const item = list[index];
      if (item) upsert(key(item), sound, params(item));
    }
  };

  const autoVehicles = (dt: number): void => {
    const mine = ctx.vehicles.mine();
    const hearing = spatial.hearing;
    engineList.length = 0;
    sirenList.length = 0;
    skidList.length = 0;
    for (const car of ctx.vehicles.list()) {
      const sound = carSound(car.id);
      if (sound.frame < 0) {
        sound.yaw = car.yaw;
        sound.speed = car.speed;
      }
      sound.frame = frame;
      sound.position.x = car.x;
      sound.position.y = car.y + 0.6;
      sound.position.z = car.z;
      sound.distance = Math.hypot(car.x - hearing.x, car.z - hearing.z);
      const yawRate = angleDelta(sound.yaw, car.yaw) / Math.max(0.001, dt);
      const lateral = Math.abs(car.speed * yawRate);
      const change = (car.speed - sound.speed) / Math.max(0.001, dt);
      const braking = Math.abs(sound.speed) > 3 ? -change * Math.sign(sound.speed) : 0;
      const launch = car.driver !== null && Math.abs(car.speed) < 10 && change * Math.sign(car.speed || 1) > 10 ? 0.45 : 0;
      const wanted = Math.min(1, Math.max(0, (lateral - 9) / 9) + Math.max(0, (braking - 17) / 12) + launch);
      sound.slip += (wanted - sound.slip) * Math.min(1, dt * (wanted > sound.slip ? 10 : 4));
      sound.yaw = car.yaw;
      sound.speed = car.speed;
      const skidding = running.get(sound.keys.skid)?.voice ? sound.slip > 0.02 : sound.slip > 0.08;
      if (skidding && sound.distance < SKID_RANGE && Math.abs(car.speed) > 1.5) {
        sound.skid.volume = sound.slip;
        sound.skid.speed = car.speed;
        skidList.push(sound);
      }
      const alarm = alarms.get(car.id);
      if (alarm !== undefined) {
        if (ctx.clock.elapsed > alarm || car.driver !== null) alarms.delete(car.id);
        else if (sound.distance < SIREN_RANGE) upsert(sound.keys.alarm, 'alarm', sound.alarm);
      }
      if (car.siren && sound.distance < SIREN_RANGE && !running.has(sound.keys.explicitSiren)) {
        sound.siren.variant = car.model;
        sirenList.push(sound);
      }
      if (car !== mine && car.driver !== null && sound.distance < ENGINE_RANGE && !running.has(sound.keys.explicitEngine)) {
        sound.engine.speed = car.speed;
        sound.engine.variant = car.model;
        engineList.push(sound);
      }
    }
    keep(
      engineList,
      ctx.compact ? 3 : 6,
      (item) => item.keys.engine,
      'engine',
      (item) => item.engine,
    );
    keep(
      sirenList,
      ctx.compact ? 2 : 3,
      (item) => item.keys.siren,
      'siren',
      (item) => item.siren,
    );
    keep(
      skidList,
      ctx.compact ? 1 : 3,
      (item) => item.keys.skid,
      'skid',
      (item) => item.skid,
    );
    if (frame % 300 === 0) for (const [id, sound] of carSounds) if (sound.frame < frame - 60) carSounds.delete(id);
  };

  const warmModels = (): void => {
    if (!library) return;
    const models = [...new Set(ctx.vehicles.list().map((car) => engineKindOf(car.model)))].sort().join(',');
    if (models === modelsWarmed) return;
    modelsWarmed = models;
    for (const kind of models.split(',')) {
      if (!kind) continue;
      for (let index = 0; index < 4; index++) library.want(`engine.${kind}:${index}`);
      library.want(`starter.${kind}`);
    }
  };

  const updateMuffle = (): void => {
    if (!mixer) return;
    const now = ctx.clock.elapsed;
    let cutoff = 20000;
    const ui = ctx.ui.get();
    if (ui.paused || (!ctx.input.touch && !ctx.input.locked && !ui.settingsOpen && !ui.scoresOpen && !ctx.map.store.get().open))
      cutoff = Math.min(cutoff, 2600);
    if (now < hurtUntil) cutoff = Math.min(cutoff, 2200);
    if (now < blastUntil) cutoff = Math.min(cutoff, 500 + 3500 * (1 - Math.min(1, (blastUntil - now) / 2.4)));
    if (knocked) cutoff = Math.min(cutoff, 560);
    if (Math.abs(cutoff - muffled) / muffled < 0.04) return;
    mixer.muffle(cutoff, cutoff < muffled ? 0.04 : 0.5);
    muffled = cutoff;
  };

  const updateHearing = (): void => {
    const camera = ctx.three.camera;
    camera.getWorldDirection(cameraForward);
    cameraUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const hearing = spatial.hearing;
    const state = ctx.player ? ctx.player.state : null;
    const car = ctx.vehicles.mine();
    if (car) {
      hearing.x = car.x;
      hearing.y = car.y + 1;
      hearing.z = car.z;
    } else if (state) {
      hearing.x = state.x;
      hearing.y = state.y + 1.2;
      hearing.z = state.z;
    } else {
      hearing.x = camera.position.x;
      hearing.y = camera.position.y;
      hearing.z = camera.position.z;
    }
    hearing.yaw = Math.atan2(-cameraForward.x, -cameraForward.z);
    const interior = ctx.interiors.current;
    hearing.indoor = interior !== null || ctx.world.isIndoors(hearing.x, hearing.z, hearing.y - 1.2);
    hearing.room = interior?.id ?? null;
    hearing.roomKind = interior?.kind ?? '';
    hearing.building = spatial.buildingAt(hearing.x, hearing.z);
    mixer?.setListener(camera.position, cameraForward, cameraUp);
  };

  const tripAlarms = (at: Vec3, radius: number, chance: number): void => {
    for (const car of ctx.vehicles.list()) {
      if (alarms.size >= 2) return;
      if (car.driver !== null || alarms.has(car.id) || Math.hypot(car.x - at.x, car.z - at.z) > radius) continue;
      if (Math.random() < chance) alarms.set(car.id, ctx.clock.elapsed + 16 + Math.random() * 10);
    }
  };

  const service: AudioService = {
    play: (event, params) => {
      if (!player || !mixer || hidden || mixer.context.state !== 'running') return;
      const settings = ctx.settings.get();
      if (settings.muted || settings.volume <= 0) return;
      guard(() => {
        player?.play(event, params);
        const at = params?.position;
        if (!at) return;
        if (event === 'explosion') tripAlarms(at, 12, 0.8);
        else if (event === 'glass' || (event === 'impact' && (params.surface === 'metal' || params.surface === 'glass')))
          tripAlarms(at, 2.8, 0.7);
        else if (event === 'crash') tripAlarms(at, 3.5, 0.6);
      });
    },
    loop: (key, sound, params) => {
      guard(() => {
        if (sound === null) {
          const entry = running.get(key);
          if (entry) stopEntry(entry);
          return;
        }
        upsert(key, sound, params ?? {});
      });
    },
  };

  return {
    name: 'audio',
    init: (context) => {
      ctx = context;
      ctx.provide('audio', service);
      library = createLibrary(runningAudio()?.sampleRate ?? 48000);
      const lib = library;
      player = createSoundPlayer({
        library: lib,
        mixer: () => mixer,
        spatial,
        occlusion,
        wet: () => wetLevel,
        compact: ctx.compact,
        onBlast: (distance, intensity) => {
          if (!mixer) return;
          const now = ctx.clock.elapsed;
          if (distance < 16) {
            const strength = (1 - distance / 16) * intensity;
            blastUntil = Math.max(blastUntil, now + 1.2 + 1.4 * strength);
            const ring = lib.get('tinnitus');
            if (ring)
              mixer.play({ buffer: ring, gain: 0.05 + 0.13 * strength, bus: 'ui', delay: distance / 343, priority: 9, group: 'boom' });
            mixer.duck(0.75, 1.4);
          } else if (distance < 45) mixer.duck(0.45, 0.6);
        },
        onHurt: (amount) => {
          hurtUntil = ctx.clock.elapsed + 0.12 + Math.min(0.25, amount * 0.3);
        },
        involvesMe: (position) => {
          const car = ctx.vehicles.mine();
          const state = ctx.player ? ctx.player.state : null;
          const x = car ? car.x : (state?.x ?? 0);
          const z = car ? car.z : (state?.z ?? 0);
          return Math.hypot(position.x - x, position.z - z) < 6;
        },
      });
      atmosphere = createAtmosphere({
        library: lib,
        mixer: () => mixer,
        spatial,
        emit: (shot) => {
          if (!mixer) return;
          const buffer = lib.pick(shot.name, shot.variants);
          if (!buffer) return;
          let gain = shot.gain;
          let cutoff: number | undefined;
          let delay = 0;
          if (shot.position) {
            const distance = spatial.distance(shot.position);
            gain *= attenuation(distance, shot.reference, shot.range, 1);
            const blocked = distance > 4 ? occlusion(shot.position, distance) : 0;
            gain *= 1 - 0.6 * blocked;
            cutoff = Math.min(airCutoff(distance), blocked > 0 ? 1200 : 20000);
            delay = distance > 20 ? distance / 343 : 0;
          }
          if (gain < 0.002) return;
          mixer.play({
            buffer,
            gain,
            bus: shot.bus,
            rate: 0.96 + Math.random() * 0.08,
            delay,
            position: shot.position,
            ...(cutoff === undefined ? {} : { cutoff }),
            send: 0.35 * wetLevel,
            priority: 1,
            group: 'critter',
          });
        },
        daylight: () => ctx.env.daylight,
        compact: ctx.compact,
        palms: () => ctx.world.layout.palms,
        insideOwned: () => {
          for (const entry of running.values()) if (entry.bus === 'room' && entry.voice) return true;
          return false;
        },
      });
      const essentials = lib.whenReady(ESSENTIAL_SOUNDS, 2500);
      for (const [name, count] of WARM_SOUNDS) lib.want(name, ctx.compact ? Math.max(1, Math.ceil(count / 2)) : count);
      const onVisibility = (): void => {
        hidden = document.hidden;
        levels();
      };
      document.addEventListener('visibilitychange', onVisibility);
      unsubscribes.push(
        () => {
          document.removeEventListener('visibilitychange', onVisibility);
        },
        ctx.settings.subscribe(levels),
        ctx.events.on('player:down', () => {
          knocked = true;
        }),
        ctx.events.on('player:spawn', () => {
          knocked = false;
        }),
        ctx.events.on('interior:enter', () => {
          probeClock = PROBE_EVERY;
        }),
        ctx.events.on('interior:exit', () => {
          probeClock = PROBE_EVERY;
        }),
      );
      ctx.expose('audio', () => ({
        state: mixer?.context.state ?? runningAudio()?.state ?? 'none',
        rate: mixer?.context.sampleRate ?? 0,
        library: library?.stats(),
        mixer: mixer?.stats(),
        loops: [...running.values()].map((entry) => ({
          key: entry.key,
          sound: entry.sound,
          live: entry.voice !== null,
          ...(entry.voice && 'rpm' in entry.voice ? { rpm: Math.round(entry.voice.rpm), gear: entry.voice.gear + 1 } : {}),
        })),
        probe,
        beds: atmosphere?.levels(),
        counts: player?.counts(),
        last: player?.last(),
        hearing: { ...spatial.hearing },
        muffled,
        errors,
      }));
      ctx.expose('audioMeter', () => mixer?.meter() ?? { peak: 0, rms: 0 });
      ctx.expose('audioPlay', (event: Parameters<AudioService['play']>[0], params?: SoundParams) => {
        service.play(event, params);
      });
      return essentials;
    },
    update: (dt) => {
      frame += 1;
      const live = ensureMixer();
      if (!live || !library) return;
      const stars = ctx.life.wanted;
      if (stars > lastStars) service.play('ui', { variant: 'alert' });
      lastStars = stars;
      if (warmed < 2 && ctx.vehicles.list().length > 0) {
        warmed += 1;
        warmModels();
      } else if (frame % 120 === 0) warmModels();
      probeClock += dt;
      if (probeClock >= PROBE_EVERY && spatial.ready()) {
        probeClock = 0;
        probe = spatial.probe();
        wetLevel = probe.wet;
        const now = ctx.clock.elapsed;
        const wanted = probe.space;
        candidateSince = wanted === lastSpace ? candidateSince : now;
        lastSpace = wanted;
        const settled = !space || (now - candidateSince > 0.6 && now - switchedAt > 1.2);
        const impulse = wanted !== space && settled ? library.get(`ir.${wanted}`) : null;
        if (impulse && live.setSpace(wanted, impulse, probe.wet)) {
          space = wanted;
          switchedAt = now;
        } else if (space) live.setSpace(space, null, probe.wet);
        live.setEcho(probe.echoLeft, probe.echoRight, probe.feedback, probe.echo);
        live.setOutdoor(spatial.hearing.indoor ? 0.32 : 1, spatial.hearing.indoor ? 520 : 20000);
      }
    },
    lateUpdate: (dt) => {
      if (!spatial.ready() && ctx.world.layout.buildings.length > 0) spatial.build(ctx.world.layout);
      updateHearing();
      const live = mixer;
      if (!live || !library || live.context.state !== 'running') return;
      const settings = ctx.settings.get();
      if (settings.muted || settings.volume <= 0 || hidden) {
        silentFor += dt;
        if (silentFor > 1.5 && !sleeping) {
          sleeping = true;
          for (const entry of running.values()) {
            entry.voice?.stop();
            entry.voice = null;
          }
          atmosphere?.stop();
        }
        if (sleeping) return;
      } else {
        silentFor = 0;
        sleeping = false;
      }
      guard(() => {
        autoVehicles(dt);
        for (const entry of [...running.values()]) {
          if (entry.key.startsWith('~') && entry.seen !== frame) {
            stopEntry(entry);
            continue;
          }
          driveLoop(entry, live, dt);
        }
        if (probe) atmosphere?.update(dt, probe);
        updateMuffle();
      });
    },
    dispose: () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
      for (const entry of [...running.values()]) stopEntry(entry);
      atmosphere?.stop();
      mixer?.dispose();
      mixer = null;
      library?.dispose();
      library = null;
    },
  };
}

export const AUDIO_SYSTEMS: readonly SystemFactory[] = [createAudioSystem];
