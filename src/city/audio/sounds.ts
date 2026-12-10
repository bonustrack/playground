import type { SoundEvent, SoundParams, Surface, Vec3 } from '../core/types';
import type { Library } from './library';
import type { BusName, Mixer } from './mixer';
import type { GunClass, MechPart } from './recipes/guns';
import { airCutoff, attenuation, type Spatial } from './space';

export type WeaponSound = GunClass | 'launcher' | 'melee' | 'throw' | 'none';

interface Layer {
  name: string;
  variants?: number;
  gain: number;
  bus?: BusName;
  rate?: number;
  spread?: number;
  delay?: number;
  send?: number;
  reference?: number;
  range?: number;
  rolloff?: number;
  priority?: number;
  group?: string;
}

interface GunSpec {
  gain: number;
  range: number;
  far: 'light' | 'heavy' | 'shotgun' | null;
  sonic: boolean;
  shell: 'brass' | 'hull' | null;
  after: { part: MechPart; at: number } | null;
}

const GUNS: Record<GunClass | 'launcher', GunSpec> = {
  pistol: { gain: 0.8, range: 520, far: 'light', sonic: false, shell: 'brass', after: null },
  magnum: { gain: 1, range: 650, far: 'heavy', sonic: true, shell: null, after: null },
  smg: { gain: 0.72, range: 480, far: 'light', sonic: false, shell: 'brass', after: null },
  rifle: { gain: 0.9, range: 700, far: 'heavy', sonic: true, shell: 'brass', after: null },
  shotgun: { gain: 1, range: 650, far: 'shotgun', sonic: false, shell: 'hull', after: { part: 'pump', at: 0.36 } },
  sniper: { gain: 1.05, range: 950, far: 'heavy', sonic: true, shell: 'brass', after: { part: 'bolt', at: 0.55 } },
  lmg: { gain: 0.92, range: 700, far: 'heavy', sonic: true, shell: 'brass', after: null },
  silenced: { gain: 0.5, range: 70, far: null, sonic: false, shell: 'brass', after: null },
  launcher: { gain: 0.9, range: 600, far: 'heavy', sonic: false, shell: null, after: null },
};

const RELOADS: Record<GunClass | 'launcher', { duration: number; steps: readonly (readonly [number, MechPart, number])[] }> = {
  pistol: {
    duration: 1.35,
    steps: [
      [0.03, 'button', 0.5],
      [0.08, 'magout', 0.6],
      [0.62, 'magin', 0.8],
    ],
  },
  silenced: {
    duration: 1.35,
    steps: [
      [0.03, 'button', 0.5],
      [0.08, 'magout', 0.6],
      [0.62, 'magin', 0.8],
    ],
  },
  magnum: {
    duration: 2.1,
    steps: [
      [0.04, 'open', 0.6],
      [0.16, 'eject', 0.6],
      [0.62, 'loader', 0.8],
    ],
  },
  smg: {
    duration: 1.7,
    steps: [
      [0.03, 'button', 0.5],
      [0.08, 'magout', 0.6],
      [0.6, 'magin', 0.8],
    ],
  },
  rifle: {
    duration: 2.1,
    steps: [
      [0.03, 'button', 0.5],
      [0.07, 'magout', 0.7],
      [0.6, 'magin', 0.85],
    ],
  },
  shotgun: { duration: 0.5, steps: [[0.12, 'shell', 0.7]] },
  sniper: {
    duration: 2.8,
    steps: [
      [0.04, 'open', 0.6],
      [0.18, 'magout', 0.6],
      [0.62, 'magin', 0.8],
    ],
  },
  lmg: {
    duration: 3.4,
    steps: [
      [0.04, 'open', 0.7],
      [0.2, 'magout', 0.7],
      [0.46, 'belt', 0.6],
      [0.66, 'magin', 0.8],
      [0.82, 'close', 0.8],
    ],
  },
  launcher: { duration: 2.6, steps: [[0.12, 'rocket', 0.8]] },
};

const COCK: Record<GunClass | 'launcher', MechPart> = {
  pistol: 'release',
  silenced: 'release',
  smg: 'charge',
  magnum: 'close',
  rifle: 'charge',
  lmg: 'charge',
  shotgun: 'pump',
  sniper: 'close',
  launcher: 'close',
};

const CYCLE: Partial<Record<GunClass | 'launcher', MechPart>> = { shotgun: 'pump', sniper: 'bolt' };

const SURFACES: readonly Surface[] = [
  'asphalt',
  'concrete',
  'grass',
  'sand',
  'water',
  'wood',
  'tile',
  'carpet',
  'metal',
  'glass',
  'dirt',
  'flesh',
];
const HARD = new Set<Surface>(['asphalt', 'concrete', 'metal', 'tile']);

const FALLBACKS: Record<string, readonly string[]> = {
  'gun.': ['gun.rifle', 'gun.pistol'],
  'far.': ['far.heavy', 'far.light'],
  'impact.': ['impact.concrete', 'impact.asphalt'],
  'step.': ['step.concrete', 'step.asphalt'],
  'land.': ['land.concrete', 'land.asphalt'],
  'whizz.': ['whizz.sonic', 'whizz.sub'],
  'shell.': ['shell.brass'],
  'horn.': ['horn.car'],
  'door.': ['door.car'],
  'marker.': ['marker.hit'],
};

const KNOWN_WEAPONS: Record<string, WeaponSound> = {
  pistol: 'pistol',
  rifle: 'rifle',
  smg: 'smg',
  shotgun: 'shotgun',
  sniper: 'sniper',
  rocket: 'launcher',
  rpg: 'launcher',
  grenade: 'throw',
  molotov: 'throw',
  bat: 'melee',
  fists: 'melee',
  knife: 'melee',
  revolver: 'magnum',
  lmg: 'lmg',
  minigun: 'lmg',
  car: 'none',
  explosion: 'none',
  fall: 'none',
  npc: 'none',
  melee: 'melee',
};

export function weaponClass(id: string | undefined): WeaponSound {
  const weapon = (id ?? 'pistol').toLowerCase();
  const known = KNOWN_WEAPONS[weapon];
  if (known) return known;
  if (/silenc|suppress/.test(weapon)) return 'silenced';
  if (/sniper|marksman|dmr|awp|barrett|scout|hunting/.test(weapon)) return 'sniper';
  if (/shotgun|pump|spas|sawn|sawed|12g/.test(weapon)) return 'shotgun';
  if (/smg|uzi|mp5|mp7|vector|mac10|tec9|p90|micro/.test(weapon)) return 'smg';
  if (/minigun|^lmg|machine.?gun|m60|gatling/.test(weapon)) return 'lmg';
  if (/rpg|launcher|bazooka|rocket|missile/.test(weapon)) return 'launcher';
  if (/grenade|molotov|throw|bomb|c4|sticky/.test(weapon)) return 'throw';
  if (/knife|bat\b|melee|fist|punch|crowbar|machete|club|hammer|katana/.test(weapon)) return 'melee';
  if (/revolver|magnum|deagle|desert|44|357/.test(weapon)) return 'magnum';
  if (/rifle|ak|m4|m16|ar15|carbine|assault|scar|famas|aug|g36|galil|bullpup/.test(weapon)) return 'rifle';
  return 'pistol';
}

function surfaceOf(value: Surface | undefined): Surface {
  return value && SURFACES.includes(value) ? value : 'concrete';
}

function hornKind(variant: string | undefined): string {
  if (variant === 'suv' || variant === 'van' || variant === 'truck' || variant === 'bus') return 'truck';
  if (variant === 'coupe' || variant === 'small' || variant === 'scooter') return 'small';
  return 'car';
}

export interface SoundDeps {
  library: Library;
  mixer: () => Mixer | null;
  spatial: Spatial;
  occlusion: (position: Vec3, distance: number) => number;
  wet: () => number;
  compact: boolean;
  onBlast: (distance: number, intensity: number) => void;
  onHurt: (amount: number) => void;
  involvesMe: (position: Vec3) => boolean;
}

export interface SoundPlayer {
  play: (event: SoundEvent, params?: SoundParams) => void;
  whizz: (at: Vec3, weapon: string, volume?: number) => void;
  starter: (kind: string) => void;
  counts: () => Record<string, number>;
  last: () => { event: string; gain: number; distance: number }[];
}

export function createSoundPlayer(deps: SoundDeps): SoundPlayer {
  const counts: Record<string, number> = {};
  const recent: { event: string; gain: number; distance: number }[] = [];
  const marks: { key: string; x: number; z: number; at: number }[] = [];
  let lastCrowdCrash = -Infinity;
  const variants = (desktop: number): number => (deps.compact ? Math.max(1, Math.ceil(desktop / 2)) : desktop);

  const duplicate = (key: string, position: Vec3 | undefined, window: number, radius: number): boolean => {
    const at = performance.now();
    while (marks.length > 0 && at - (marks[0]?.at ?? 0) > 2000) marks.shift();
    const x = position?.x ?? 0;
    const z = position?.z ?? 0;
    for (const mark of marks) if (mark.key === key && at - mark.at < window && Math.hypot(mark.x - x, mark.z - z) < radius) return true;
    marks.push({ key, x, z, at });
    if (marks.length > 64) marks.shift();
    return false;
  };

  const fallback = (name: string): AudioBuffer | null => {
    const family = name.slice(0, name.indexOf('.') + 1);
    for (const other of FALLBACKS[family] ?? []) {
      const buffer = deps.library.get(other);
      if (buffer) return buffer;
    }
    return null;
  };

  const emit = (layer: Layer, params: SoundParams | undefined, position: Vec3 | null): number => {
    const mixer = deps.mixer();
    if (!mixer) return 0;
    const buffer = deps.library.pick(layer.name, layer.variants ?? 1) ?? fallback(layer.name);
    if (!buffer) return 0;
    const volume = params?.volume ?? 1;
    const spread = layer.spread ?? 0.03;
    const rate = (layer.rate ?? 1) * (params?.pitch ?? 1) * (1 + (Math.random() * 2 - 1) * spread);
    let gain = layer.gain * volume;
    let send = (layer.send ?? 0.25) * deps.wet();
    let delay = layer.delay ?? 0;
    let cutoff: number | undefined;
    let distance = 0;
    if (position) {
      distance = deps.spatial.distance(position);
      const range = layer.range ?? 60;
      const reference = layer.reference ?? 2;
      const rolloff = layer.rolloff ?? 1;
      const direct = attenuation(distance, reference, range, rolloff);
      if (direct <= 0) return 0;
      const occlusion = distance > 3 ? deps.occlusion(position, distance) : 0;
      const reverberant = attenuation(distance, reference, range, rolloff * 0.55);
      gain *= direct * (1 - 0.62 * occlusion);
      send = Math.min(3, (send * reverberant * (1 + occlusion * 0.8)) / Math.max(0.02, direct * (1 - 0.62 * occlusion)));
      cutoff = Math.min(airCutoff(distance), occlusion > 0 ? 650 + 9000 * (1 - occlusion) ** 2 : 20000);
      if (distance > 12) delay += distance / 343;
    }
    if (gain < 0.002) return 0;
    const played = mixer.play({
      buffer,
      gain,
      bus: layer.bus ?? 'sfx',
      rate,
      delay,
      position: position && distance > 0.8 ? position : null,
      ...(cutoff === undefined ? {} : { cutoff }),
      send,
      priority: layer.priority ?? 5,
      group: layer.group ?? 'misc',
    });
    if (!played) return 0;
    recent.push({ event: layer.name, gain: Math.round(gain * 1000) / 1000, distance: Math.round(distance) });
    if (recent.length > 24) recent.shift();
    return gain;
  };

  const mech = (part: MechPart, gain: number, at: number, position: Vec3 | null, params?: SoundParams): void => {
    emit({ name: `mech.${part}`, gain, delay: at, send: 0.15, reference: 1.5, range: 30, priority: 4, group: 'mech' }, params, position);
  };

  const gunshot = (params: SoundParams | undefined, forced?: GunClass | 'launcher'): void => {
    const kind = forced ?? weaponClass(params?.weapon);
    const position = params?.position ?? null;
    if (kind === 'none') return;
    if (kind === 'melee') {
      emit({ name: 'mech.swing', gain: 0.5, reference: 1.5, range: 25, group: 'mech' }, params, position);
      return;
    }
    if (kind === 'throw') {
      emit({ name: 'mech.throw', gain: 0.55, reference: 1.5, range: 25, group: 'mech' }, params, position);
      return;
    }
    const spec = GUNS[kind];
    const name = `gun.${kind}`;
    if (!position) {
      emit({ name, variants: variants(3), gain: 0.95 * spec.gain, spread: 0.035, send: 0.65, priority: 10, group: 'gun' }, params, null);
      return;
    }
    const distance = deps.spatial.distance(position);
    const far = spec.far ? Math.max(0, Math.min(1, (distance - 35) / 110)) : 0;
    if (far < 0.98)
      emit(
        {
          name,
          variants: variants(3),
          gain: spec.gain * (1 - far * far),
          reference: 10,
          range: spec.range,
          spread: 0.04,
          send: 0.6,
          priority: 8,
          group: 'gun',
        },
        params,
        position,
      );
    if (spec.far && far > 0.02)
      emit(
        {
          name: `far.${spec.far}`,
          variants: 2,
          gain: spec.gain * 1.25 * Math.sqrt(far),
          reference: 10,
          range: spec.range,
          spread: 0.05,
          send: 0.45,
          priority: 7,
          group: 'gun',
        },
        params,
        position,
      );
    const cycle = CYCLE[kind];
    if (cycle && distance < 25) mech(cycle, 0.5, kind === 'sniper' ? 0.56 : 0.34, position, params);
  };

  const reload = (params: SoundParams | undefined): void => {
    const kind = weaponClass(params?.weapon);
    if (kind === 'none' || kind === 'melee' || kind === 'throw') return;
    const plan = RELOADS[kind];
    const duration = params?.duration && params.duration > 0.2 ? params.duration : plan.duration;
    for (const [at, part, gain] of plan.steps) mech(part, gain * 0.7, at * duration, params?.position ?? null, params);
  };

  const impact = (params: SoundParams | undefined): void => {
    const position = params?.position;
    if (!position || duplicate('impact', position, 140, 0.8)) return;
    const surface = surfaceOf(params?.surface);
    emit(
      {
        name: `impact.${surface}`,
        variants: variants(3),
        gain: 0.75,
        reference: 3,
        range: 90,
        spread: 0.06,
        send: 0.35,
        priority: 5,
        group: 'impact',
      },
      params,
      position,
    );
    const chance = surface === 'metal' ? 0.45 : HARD.has(surface) ? 0.22 : 0;
    if (Math.random() < chance && deps.spatial.distance(position) > 2.5)
      emit(
        {
          name: 'ricochet',
          variants: variants(3),
          gain: 0.5,
          delay: 0.01,
          reference: 3,
          range: 80,
          spread: 0.08,
          send: 0.4,
          priority: 4,
          group: 'impact',
        },
        params,
        position,
      );
  };

  const explosion = (params: SoundParams | undefined): void => {
    const position = params?.position ?? null;
    const intensity = Math.max(0.2, Math.min(1, params?.intensity ?? 0.7));
    const distance = position ? deps.spatial.distance(position) : 0;
    const far = Math.max(0, Math.min(1, (distance - 70) / 230));
    if (far < 0.98)
      emit(
        {
          name: 'boom',
          variants: 2,
          gain: (0.55 + 0.45 * intensity) * (1 - far * far),
          reference: 12,
          range: 2000,
          spread: 0.05,
          send: 0.7,
          priority: 10,
          group: 'boom',
        },
        params,
        position,
      );
    if (far > 0.02)
      emit(
        {
          name: 'rumble',
          gain: (0.6 + 0.4 * intensity) * 1.2 * Math.sqrt(far),
          reference: 12,
          range: 2000,
          send: 0.6,
          priority: 9,
          group: 'boom',
        },
        params,
        position,
      );
    deps.onBlast(distance, intensity);
  };

  const footstep = (params: SoundParams | undefined): void => {
    const surface = surfaceOf(params?.surface);
    const position = params?.position ?? null;
    const run = (params?.volume ?? 0.6) > 0.75;
    emit(
      {
        name: `step.${surface}`,
        variants: variants(4),
        gain: position ? 0.5 : 0.26,
        rate: run ? 1.06 : 1,
        spread: 0.06,
        send: 0.12,
        reference: 1.5,
        range: 32,
        rolloff: 1.2,
        priority: position ? 2 : 3,
        group: 'step',
      },
      params,
      position,
    );
  };

  const handlers: Partial<Record<SoundEvent, (params?: SoundParams) => void>> = {
    gunshot,
    reload,
    impact,
    explosion,
    footstep,
    dryfire: (params) => mech('dry', 0.6, 0, params?.position ?? null, params),
    switch: (params) => mech('switch', 0.5, 0, params?.position ?? null, params),
    cock: (params) => {
      const kind = weaponClass(params?.weapon);
      if (kind === 'none' || kind === 'melee' || kind === 'throw') return;
      mech(COCK[kind], 0.65, 0, params?.position ?? null, params);
    },
    bolt: (params) => {
      const kind = weaponClass(params?.weapon);
      if (kind === 'none' || kind === 'melee' || kind === 'throw') return;
      mech(CYCLE[kind] ?? 'charge', 0.6, 0, params?.position ?? null, params);
    },
    rocket: (params) => gunshot(params, 'launcher'),
    aim: (params) => mech('aim', 0.4, 0, params?.position ?? null, params),
    scope: (params) => {
      const into = (params?.intensity ?? 1) >= 0.5;
      emit({ name: 'mech.scope', gain: into ? 0.35 : 0.22, rate: into ? 1 : 0.88, spread: 0.02, send: 0.05, group: 'mech' }, params, null);
    },
    breath: (params) => {
      const intensity = params?.intensity ?? 1;
      if (intensity >= 0.95) emit({ name: 'mech.breathin', gain: 0.3, spread: 0.04, send: 0.04, group: 'mech' }, params, null);
      else
        emit(
          { name: 'mech.breathout', gain: intensity >= 0.7 ? 0.42 : 0.24, rate: intensity >= 0.7 ? 1.08 : 1, send: 0.04, group: 'mech' },
          params,
          null,
        );
    },
    pin: (params) => mech('pin', 0.6, 0, params?.position ?? null, params),
    throw: (params) => mech('throw', 0.6, 0, params?.position ?? null, params),
    swing: (params) => {
      const kind = (params?.weapon ?? '').toLowerCase();
      emit(
        {
          name: 'mech.swing',
          gain: kind.includes('bat') ? 0.6 : 0.42,
          rate: kind.includes('bat') ? 0.82 : 1.1,
          reference: 1.5,
          range: 25,
          group: 'mech',
        },
        params,
        params?.position ?? null,
      );
    },
    melee: (params) => {
      const weapon = (params?.weapon ?? '').toLowerCase();
      const position = params?.position ?? null;
      const surface = surfaceOf(params?.surface);
      const part: MechPart = weapon.includes('bat') ? 'bat' : /knife|machete|blade|katana/.test(weapon) ? 'stab' : 'punch';
      emit({ name: `mech.${part}`, gain: 0.75, reference: 2, range: 35, send: 0.18, priority: 6, group: 'impact' }, params, position);
      if (surface !== 'flesh' && position)
        emit(
          { name: `impact.${surface}`, variants: variants(3), gain: 0.45, reference: 2, range: 40, send: 0.2, group: 'impact' },
          params,
          position,
        );
    },
    headshot: (params) => {
      emit({ name: 'marker.head', gain: 0.4, bus: 'ui', spread: 0.02, send: 0, group: 'ui', priority: 8 }, params, null);
    },
    punch: (params) => {
      emit({ name: 'mech.punch', gain: 0.7, reference: 2, range: 30, send: 0.15, group: 'impact' }, params, params?.position ?? null);
    },
    bounce: (params) => {
      const intensity = Math.max(0.15, Math.min(1, params?.intensity ?? 0.6));
      emit(
        { name: 'mech.bounce', gain: 0.75 * intensity, reference: 2, range: 45, spread: 0.08, group: 'impact' },
        params,
        params?.position ?? null,
      );
    },
    shell: (params) => {
      const kind = weaponClass(params?.weapon);
      if (duplicate('shell', params?.position, 900, 3)) return;
      emit(
        {
          name: kind === 'shotgun' ? 'shell.hull' : 'shell.brass',
          variants: 2,
          gain: 0.18,
          reference: 1.5,
          range: 18,
          group: 'mech',
          priority: 2,
        },
        params,
        params?.position ?? null,
      );
    },
    whizz: (params) => {
      if (params?.position) api.whizz(params.position, params.weapon ?? 'rifle', params.volume ?? 1);
    },
    ricochet: (params) => {
      emit(
        { name: 'ricochet', variants: variants(3), gain: 0.55, reference: 3, range: 80, spread: 0.08, send: 0.4, group: 'impact' },
        params,
        params?.position ?? null,
      );
    },
    glass: (params) => {
      emit(
        { name: 'glass', variants: 2, gain: 0.8, reference: 4, range: 120, send: 0.35, priority: 6, group: 'impact' },
        params,
        params?.position ?? null,
      );
    },
    jump: (params) => {
      emit(
        { name: 'jump', variants: 2, gain: 0.35, send: 0.08, reference: 1.5, range: 25, group: 'step' },
        params,
        params?.position ?? null,
      );
    },
    land: (params) => {
      emit(
        {
          name: `land.${surfaceOf(params?.surface)}`,
          variants: 2,
          gain: 0.7,
          send: 0.15,
          reference: 1.5,
          range: 35,
          group: 'step',
          priority: 4,
        },
        params,
        params?.position ?? null,
      );
    },
    hit: (params) => {
      emit(
        { name: params?.variant === 'head' ? 'marker.head' : 'marker.hit', gain: 0.32, bus: 'ui', spread: 0.02, send: 0, group: 'ui' },
        params,
        null,
      );
    },
    kill: (params) => {
      emit({ name: 'marker.kill', gain: 0.5, bus: 'ui', spread: 0, send: 0, group: 'ui', priority: 8 }, params, null);
    },
    hurt: (params) => {
      emit({ name: 'hurt', variants: 2, gain: 0.6, send: 0.1, priority: 9 }, params, params?.position ?? null);
      if (!params?.position) deps.onHurt(params?.intensity ?? 0.3);
    },
    ko: (params) => {
      emit({ name: 'ko', gain: 0.8, send: 0.2, priority: 9 }, params, params?.position ?? null);
    },
    respawn: (params) => {
      emit({ name: 'respawn', gain: 0.4, bus: 'ui', send: 0, spread: 0, group: 'ui' }, params, null);
    },
    pickup: (params) => {
      const kind = (params?.weapon ?? '').toLowerCase();
      mech(kind === 'armor' ? 'armor' : kind === 'ammo' ? 'ammo' : 'pickup', 0.6, 0, params?.position ?? null, params);
    },
    cash: (params) => {
      emit({ name: 'cash', gain: 0.42, bus: 'ui', send: 0, spread: 0.03, group: 'ui' }, params, null);
    },
    door: (params) => {
      const kind = params?.variant === 'wood' || params?.variant === 'shop' || params?.variant === 'metal' ? params.variant : 'car';
      emit(
        { name: `door.${kind}`, gain: 0.7, reference: 2, range: 55, spread: 0.04, send: 0.3, priority: 6 },
        params,
        params?.position ?? null,
      );
    },
    crash: (params) => {
      const intensity = Math.max(0.1, Math.min(1, params?.intensity ?? 0.5));
      const position = params?.position ?? null;
      const mine = !position || deps.involvesMe(position);
      if (duplicate('crash', position ?? undefined, 1400, 7)) return;
      if (!mine) {
        const now = performance.now();
        if (now - lastCrowdCrash < 3500 && intensity < 0.8) return;
        lastCrowdCrash = now;
      }
      emit(
        { name: 'crash', variants: 2, gain: 0.45 + 0.55 * intensity, reference: 6, range: 180, send: 0.45, priority: 8 },
        params,
        position,
      );
      if (intensity > (mine ? 0.55 : 0.8))
        emit(
          { name: 'glass', variants: 2, gain: 0.55 * intensity, delay: 0.015, reference: 5, range: 120, send: 0.3, priority: 6 },
          params,
          position,
        );
    },
    bump: (params) => {
      emit({ name: 'bump', variants: 2, gain: 0.7, reference: 3, range: 60, send: 0.2, priority: 6 }, params, params?.position ?? null);
    },
    horn: (params) => {
      emit(
        { name: `horn.${hornKind(params?.variant)}`, gain: 0.75, reference: 6, range: 260, spread: 0.01, send: 0.5, priority: 7 },
        params,
        params?.position ?? null,
      );
    },
    splash: (params) => {
      emit({ name: 'splash', gain: 0.8, reference: 3, range: 80, send: 0.25, priority: 6 }, params, params?.position ?? null);
    },
    ui: (params) => {
      const variant = params?.variant;
      const kind = variant === 'open' || variant === 'close' || variant === 'error' || variant === 'alert' ? variant : 'click';
      emit({ name: `ui.${kind}`, gain: kind === 'alert' ? 0.32 : 0.4, bus: 'ui', send: 0, spread: 0, group: 'ui' }, params, null);
    },
  };

  const api: SoundPlayer = {
    play: (event, params) => {
      counts[event] = (counts[event] ?? 0) + 1;
      handlers[event]?.(params);
    },
    whizz: (at, weapon, volume = 1) => {
      if (duplicate('whizz', at, 60, 2)) return;
      const spec = GUNS[weaponClass(weapon) as GunClass] ?? GUNS.pistol;
      emit(
        {
          name: spec.sonic ? 'whizz.sonic' : 'whizz.sub',
          variants: 2,
          gain: 0.7 * volume,
          reference: 1,
          range: 12,
          spread: 0.08,
          send: 0.2,
          priority: 7,
          group: 'impact',
        },
        undefined,
        at,
      );
    },
    starter: (kind) => {
      emit({ name: `starter.${kind}`, gain: 0.45, spread: 0.02, send: 0.1, priority: 6 }, undefined, null);
    },
    counts: () => ({ ...counts }),
    last: () => [...recent],
  };
  return api;
}

export const ESSENTIAL_SOUNDS: readonly string[] = [
  'gun.pistol',
  'gun.rifle',
  'far.light',
  'far.heavy',
  'impact.concrete',
  'impact.asphalt',
  'step.concrete',
  'step.asphalt',
  'marker.hit',
  'door.car',
  'mech.switch',
  'ir.street',
  'ir.open',
];

const MECH_PARTS: readonly MechPart[] = [
  'button',
  'magout',
  'magin',
  'release',
  'charge',
  'shell',
  'pump',
  'bolt',
  'open',
  'close',
  'rocket',
  'dry',
  'switch',
  'pickup',
  'scope',
  'pin',
  'throw',
  'bounce',
  'swing',
  'punch',
  'aim',
  'bat',
  'breathin',
  'breathout',
  'armor',
  'ammo',
];

export const WARM_SOUNDS: readonly (readonly [string, number])[] = [
  ['bed.traffic', 1],
  ['bed.wind', 1],
  ['road', 1],
  ['gun.pistol', 3],
  ['gun.rifle', 3],
  ['gun.smg', 3],
  ['gun.shotgun', 3],
  ['gun.sniper', 3],
  ['gun.launcher', 2],
  ['far.light', 2],
  ['far.heavy', 2],
  ['far.shotgun', 2],
  ['whizz.sonic', 2],
  ['whizz.sub', 2],
  ['ricochet', 3],
  ['shell.brass', 2],
  ['shell.hull', 2],
  ['impact.concrete', 3],
  ['impact.asphalt', 3],
  ['impact.metal', 3],
  ['impact.glass', 2],
  ['impact.flesh', 2],
  ['impact.grass', 2],
  ['impact.wood', 2],
  ['impact.sand', 2],
  ['impact.tile', 2],
  ['impact.water', 2],
  ['impact.dirt', 2],
  ['step.concrete', 4],
  ['step.asphalt', 4],
  ['step.grass', 4],
  ['step.sand', 4],
  ['step.tile', 3],
  ['step.wood', 3],
  ['step.metal', 3],
  ['step.carpet', 3],
  ['step.water', 3],
  ['land.concrete', 2],
  ['land.asphalt', 2],
  ['land.grass', 2],
  ['land.sand', 2],
  ['jump', 2],
  ['marker.head', 1],
  ['marker.kill', 1],
  ['hurt', 2],
  ['ko', 1],
  ['respawn', 1],
  ...MECH_PARTS.map((part) => [`mech.${part}`, 1] as const),
  ['cash', 1],
  ['crash', 2],
  ['bump', 2],
  ['glass', 2],
  ['boom', 2],
  ['rumble', 1],
  ['tinnitus', 1],
  ['horn.car', 1],
  ['horn.truck', 1],
  ['horn.small', 1],
  ['door.wood', 1],
  ['door.shop', 1],
  ['skid', 1],
  ['rocketloop', 1],
  ['ir.canyon', 1],
  ['ir.room', 1],
  ['ir.hall', 1],
  ['bed.surf', 1],
  ['bed.crickets', 1],
  ['bed.room', 1],
  ['bed.shop', 1],
  ['bed.hall', 1],
  ['critter.tweet', 2],
  ['critter.coo', 2],
  ['critter.gull', 2],
  ['critter.trill', 2],
  ['critter.warble', 2],
  ['ui.click', 1],
  ['ui.alert', 1],
  ['splash', 1],
];
