import type { Vec3 } from '../core/types';
import { SEA_FROM } from '../world/layout';
import type { Library } from './library';
import type { BusName, Mixer } from './mixer';
import { createLoopVoice, createSirenVoice, type LoopVoice } from './motors';
import { airCutoff, attenuation, type Probe, type Spatial } from './space';

export interface OneShot {
  name: string;
  variants: number;
  gain: number;
  position: Vec3 | null;
  bus: BusName;
  range: number;
  reference: number;
}

export interface AtmosphereDeps {
  library: Library;
  mixer: () => Mixer | null;
  spatial: Spatial;
  emit: (shot: OneShot) => void;
  daylight: () => number;
  compact: boolean;
  palms: () => readonly { x: number; z: number }[];
  insideOwned: () => boolean;
}

export interface Atmosphere {
  update: (dt: number, probe: Probe) => void;
  levels: () => Record<string, number>;
  stop: () => void;
}

interface Bed {
  name: string;
  bus: BusName;
  positional: boolean;
  voice: LoopVoice | null;
  level: number;
  quietFor: number;
}

interface Passing {
  voice: LoopVoice;
  x: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  life: number;
  last: number;
}

const BED_NAMES = ['traffic', 'wind', 'surf', 'crickets', 'room', 'crowd'] as const;
type BedName = (typeof BED_NAMES)[number];

export function createAtmosphere(deps: AtmosphereDeps): Atmosphere {
  const beds: Record<BedName, Bed> = {
    traffic: { name: 'bed.traffic', bus: 'amb', positional: false, voice: null, level: 0, quietFor: 0 },
    wind: { name: 'bed.wind', bus: 'amb', positional: false, voice: null, level: 0, quietFor: 0 },
    surf: { name: 'bed.surf', bus: 'amb', positional: true, voice: null, level: 0, quietFor: 0 },
    crickets: { name: 'bed.crickets', bus: 'amb', positional: false, voice: null, level: 0, quietFor: 0 },
    room: { name: 'bed.room', bus: 'room', positional: false, voice: null, level: 0, quietFor: 0 },
    crowd: { name: 'bed.crowd', bus: 'amb', positional: false, voice: null, level: 0, quietFor: 0 },
  };
  const timers = {
    bird: 2 + Math.random() * 4,
    gull: 3,
    horn: 20 + Math.random() * 30,
    siren: 50 + Math.random() * 80,
    plane: 120 + Math.random() * 120,
  };
  let passing: Passing | null = null;
  let roomName = 'bed.room';
  const surfAt = { x: SEA_FROM + 10, y: 0.4, z: 0 };

  const setBed = (bed: Bed, level: number, dt: number, position: Vec3 | null, cutoff = 20000): void => {
    const mixer = deps.mixer();
    bed.level = level;
    if (!mixer) return;
    if (level < 0.004) {
      bed.quietFor += dt;
      if (bed.voice && bed.quietFor > 4) {
        bed.voice.stop();
        bed.voice = null;
      }
    } else bed.quietFor = 0;
    if (!bed.voice && level >= 0.004) {
      const buffer = deps.library.get(bed.name);
      if (!buffer) return;
      bed.voice = createLoopVoice(mixer, buffer, bed.bus, bed.positional);
    }
    bed.voice?.update({ gain: level, cutoff, send: 0, position, doppler: 1, dt, tau: 0.9 });
  };

  const around = (min: number, max: number, height: number): Vec3 => {
    const hearing = deps.spatial.hearing;
    const angle = Math.random() * Math.PI * 2;
    const distance = min + Math.random() * (max - min);
    return { x: hearing.x + Math.cos(angle) * distance, y: hearing.y + height, z: hearing.z + Math.sin(angle) * distance };
  };

  const nearPalm = (): Vec3 | null => {
    const hearing = deps.spatial.hearing;
    let best: { x: number; z: number } | null = null;
    let bestDistance = 45;
    for (const palm of deps.palms()) {
      const distance = Math.hypot(palm.x - hearing.x, palm.z - hearing.z);
      if (distance < bestDistance && distance > 6 && Math.random() < 0.5) {
        best = palm;
        bestDistance = distance;
      }
    }
    return best ? { x: best.x, y: 6 + Math.random() * 2, z: best.z } : null;
  };

  const spawnSiren = (): void => {
    const mixer = deps.mixer();
    if (!mixer || passing) return;
    const hearing = deps.spatial.hearing;
    const angle = Math.random() * Math.PI * 2;
    const distance = 200 + Math.random() * 150;
    const heading = angle + Math.PI / 2 + (Math.random() - 0.5) * 0.8;
    const speed = 16 + Math.random() * 8;
    const life = 14 + Math.random() * 6;
    const x = hearing.x + Math.cos(angle) * distance - Math.cos(heading) * speed * life * 0.5;
    const z = hearing.z + Math.sin(angle) * distance - Math.sin(heading) * speed * life * 0.5;
    passing = {
      voice: createSirenVoice(mixer, 'police', true),
      x,
      z,
      vx: Math.cos(heading) * speed,
      vz: Math.sin(heading) * speed,
      age: 0,
      life,
      last: Math.hypot(x - hearing.x, z - hearing.z),
    };
  };

  const updatePassing = (dt: number, indoor: boolean): void => {
    if (!passing) return;
    passing.age += dt;
    passing.x += passing.vx * dt;
    passing.z += passing.vz * dt;
    const hearing = deps.spatial.hearing;
    const distance = Math.hypot(passing.x - hearing.x, passing.z - hearing.z);
    const radial = (distance - passing.last) / Math.max(0.001, dt);
    passing.last = distance;
    const fade = Math.min(1, passing.age / 3, (passing.life - passing.age) / 3);
    const gain = Math.max(0, fade) * attenuation(distance, 12, 700, 1) * 0.9 * (indoor ? 0.35 : 1);
    passing.voice.update({
      gain,
      cutoff: Math.min(airCutoff(distance), indoor ? 700 : 4200),
      send: 1.4,
      position: { x: passing.x, y: 1.5, z: passing.z },
      doppler: 343 / (343 + Math.max(-60, Math.min(60, radial))),
      dt,
    });
    if (passing.age >= passing.life) {
      passing.voice.stop();
      passing = null;
    }
  };

  let pending = 0;
  return {
    update: (frameDt, probe) => {
      pending += frameDt;
      updatePassing(frameDt, deps.spatial.hearing.indoor);
      if (pending < 0.1) return;
      const dt = pending;
      pending = 0;
      const hearing = deps.spatial.hearing;
      const day = Math.max(0, Math.min(1, deps.daylight()));
      const night = 1 - day;
      const indoor = hearing.indoor;
      const urban = Math.min(1, probe.enclosure * 1.2 + probe.height / 70);
      const traffic = (0.2 + 0.5 * urban) * (1 - 0.45 * night) * (1 - 0.65 * probe.beach) * (1 - 0.5 * probe.elevation);
      setBed(beds.traffic, traffic * 0.85, dt, null);
      const wind = 0.08 + 0.32 * probe.beach + 0.55 * probe.elevation + 0.12 * (1 - probe.enclosure);
      setBed(beds.wind, Math.min(0.9, wind) * 0.8, dt, null);
      surfAt.z = hearing.z;
      surfAt.y = hearing.y < -10 ? hearing.y : 0.4;
      const surfDistance = Math.max(0, SEA_FROM + 4 - hearing.x);
      setBed(beds.surf, attenuation(surfDistance + 6, 18, 320, 1.05) * 1.1, dt, surfAt, airCutoff(surfDistance));
      const crickets = night * (0.18 + 0.82 * probe.park) * (1 - 0.6 * urban) * (1 - 0.7 * probe.beach);
      setBed(beds.crickets, crickets * 0.9, dt, null);
      const crowd = day * Math.max(0, urban - 0.55) * 0.3 * (1 - probe.elevation);
      setBed(beds.crowd, crowd, dt, null);
      const roomKind = hearing.roomKind;
      const wantedRoom = /guns|market|shop|store/.test(roomKind)
        ? 'bed.shop'
        : /garage|bank|lobby|hall|mall|club/.test(roomKind)
          ? 'bed.hall'
          : 'bed.room';
      if (wantedRoom !== roomName) {
        beds.room.voice?.stop();
        beds.room.voice = null;
        beds.room.name = wantedRoom;
        roomName = wantedRoom;
      }
      setBed(beds.room, indoor && !deps.insideOwned() ? 0.5 : 0, dt, null);
      const mixer = deps.mixer();
      if (!mixer) return;
      timers.bird -= dt;
      if (timers.bird <= 0) {
        const rate = indoor ? 0 : day * (0.04 + 0.3 * probe.park + 0.06 * urban) * (1 - 0.6 * probe.elevation);
        timers.bird = rate > 0.001 ? (0.4 + Math.random() * 1.6) / rate : 6;
        if (rate > 0.001) {
          const pigeon = urban > 0.5 && probe.park < 0.4 && Math.random() < 0.55;
          const kind = pigeon ? 'coo' : ((['tweet', 'trill', 'warble', 'tweet'] as const)[Math.floor(Math.random() * 4)] ?? 'tweet');
          const position = (!pigeon && nearPalm()) || around(10, 32, pigeon ? 1 + Math.random() * 6 : 4 + Math.random() * 5);
          deps.emit({ name: `critter.${kind}`, variants: 2, gain: pigeon ? 0.35 : 0.3, position, bus: 'amb', range: 60, reference: 4 });
        }
      }
      timers.gull -= dt;
      if (timers.gull <= 0) {
        const rate = indoor ? 0 : day * probe.beach * 0.14;
        timers.gull = rate > 0.001 ? (0.5 + Math.random()) / rate : 8;
        if (rate > 0.001)
          deps.emit({
            name: 'critter.gull',
            variants: 2,
            gain: 0.4,
            position: { x: hearing.x + 15 + Math.random() * 40, y: 12 + Math.random() * 12, z: hearing.z + (Math.random() - 0.5) * 60 },
            bus: 'amb',
            range: 140,
            reference: 8,
          });
      }
      timers.horn -= dt;
      if (timers.horn <= 0) {
        timers.horn = 25 + Math.random() * 45;
        if (!indoor && urban > 0.25 && Math.random() < 0.7 - night * 0.3)
          deps.emit({
            name: (['horn.car', 'horn.truck', 'horn.small'] as const)[Math.floor(Math.random() * 3)] ?? 'horn.car',
            variants: 1,
            gain: 0.55,
            position: around(70, 160, 1),
            bus: 'amb',
            range: 400,
            reference: 6,
          });
      }
      timers.siren -= dt;
      if (timers.siren <= 0) {
        timers.siren = (night > 0.5 ? 70 : 120) + Math.random() * 120;
        if (!deps.compact || Math.random() < 0.5) spawnSiren();
      }
      timers.plane -= dt;
      if (timers.plane <= 0) {
        timers.plane = 160 + Math.random() * 200;
        if (!indoor)
          deps.emit({
            name: 'plane',
            variants: 1,
            gain: 0.22 + 0.15 * probe.elevation,
            position: null,
            bus: 'amb',
            range: 1,
            reference: 1,
          });
      }
    },
    levels: () => {
      const out: Record<string, number> = {};
      for (const name of BED_NAMES) out[name] = Math.round(beds[name].level * 1000) / 1000;
      out.passing = passing ? 1 : 0;
      return out;
    },
    stop: () => {
      for (const name of BED_NAMES) {
        beds[name].voice?.stop();
        beds[name].voice = null;
      }
      passing?.voice.stop();
      passing = null;
    },
  };
}
