import { harborSound, underfoot } from './harbor';
import { runningAudio } from '../../sound';
import type { Vec3 } from '../core/math';
import type { MechPart } from './recipes/guns';
import type { Ground } from './recipes/world';
import { createLibrary, type Library } from './library';
import { createMixer, type Mixer } from './mixer';

export interface GameAudio {
  shot: (sound: 'rifle' | 'pistol', at: Vec3 | null) => void;
  mech: (part: MechPart, at: Vec3 | null) => void;
  step: (ground: Ground, at: Vec3 | null, loud: number) => void;
  land: (ground: Ground, at: Vec3 | null) => void;
  impact: (ground: Ground, at: Vec3) => void;
  marker: (kind: 'hit' | 'head' | 'kill') => void;
  hurt: () => void;
  respawn: () => void;
  frame: (listener: Vec3, forward: Vec3, volume: number, feet: Vec3) => void;
  warm: (timeoutMs: number) => Promise<void>;
  dispose: () => void;
}

const ESSENTIAL = ['gun.rifle', 'gun.pistol', 'mech.dry', 'mech.magout', 'mech.magin', 'mech.rack', 'mech.switch', 'marker.hit', 'marker.head', 'marker.kill', 'hurt', 'respawn', 'step.concrete', 'land.concrete'] as const;
const VARIANTS: Record<string, number> = { 'gun.rifle': 3, 'gun.pistol': 3, 'step.concrete': 4, 'step.metal': 3, 'step.wood': 3, 'step.sand': 3 };
const UP = { x: 0, y: 1, z: 0 };

export function createGameAudio(compact: boolean): GameAudio {
  const library: Library = createLibrary(48000);
  let mixer: Mixer | null = null;
  let disposed = false;
  let listener: Vec3 = { x: 0, y: 0, z: 0 };
  let level = -1;
  let ambience: ReturnType<typeof harborSound> | undefined;

  const ready = (): Mixer | null => {
    if (disposed) return null;
    if (mixer) return mixer.context.state === 'running' ? mixer : null;
    const context = runningAudio();
    if (!context) return null;
    library.setRate(context.sampleRate);
    mixer = createMixer(context, compact);
    ambience = harborSound(mixer, library);
    level = -1;
    return mixer;
  };

  const play = (name: string, gain: number, at: Vec3 | null, options: { group?: string; priority?: number; rate?: number; reach?: number } = {}): void => {
    const output = ready();
    const buffer = library.pick(name, Math.min(compact ? 1 : 2, VARIANTS[name] ?? 1));
    if (!output || !buffer) return;
    let loudness = gain;
    let cutoff = 20000;
    if (at) {
      const distance = Math.hypot(at.x - listener.x, at.y - listener.y, at.z - listener.z);
      const reach = options.reach ?? 4;
      loudness = gain * Math.min(1, reach / Math.max(reach, distance));
      cutoff = 20000 / (1 + distance / 35);
      if (loudness < 0.01) return;
    }
    output.play({
      buffer,
      gain: loudness,
      position: at,
      cutoff,
      bus: at ? 'sfx' : 'ui',
      group: options.group ?? 'misc',
      priority: options.priority ?? 5,
      rate: options.rate ?? 1,
      send: options.group === 'gun' ? 0.68 : options.group === 'impact' ? 0.38 : options.group === 'step' ? 0.24 : 0,
    });
  };

  for (const ground of ['metal', 'water', 'wood', 'sand', 'tile', 'asphalt']) {
    library.want('step.' + ground);
    library.want('land.' + ground);
  }

  return {
    shot: (sound, at) => {
      play(`gun.${sound}`, at ? 1 : 0.75, at, { group: 'gun', priority: 8, reach: 10, rate: 0.97 + Math.random() * 0.06 });
    },
    mech: (part, at) => {
      play(`mech.${part}`, 0.5, at, { group: 'mech', reach: 3 });
    },
    step: (ground, at, loud) => {
      play(`step.${at ? underfoot(at) : ground}`, (at ? 0.9 : 0.32) * loud, at, { group: 'step', reach: 6, rate: 0.95 + Math.random() * 0.1 });
    },
    land: (ground, at) => {
      play(`land.${at ? underfoot(at) : ground}`, at ? 0.8 : 0.4, at, { group: 'step', reach: 6 });
    },
    impact: (ground, at) => {
      play(`impact.${ground}`, 0.45, at, { group: 'impact', reach: 5 });
    },
    marker: (kind) => {
      play(`marker.${kind}`, kind === 'kill' ? 0.6 : 0.42, null, { group: 'ui', priority: 9 });
    },
    hurt: () => {
      play('hurt', 0.55, null, { priority: 9 });
    },
    respawn: () => {
      play('respawn', 0.4, null, { priority: 7 });
    },
    frame: (position, forward, volume, feet) => {
      listener = position;
      const output = ready();
      if (!output) return;
      ambience?.update(feet);
      output.setListener(position, forward, UP);
      if (volume !== level) {
        level = volume;
        output.setLevels(volume, 1);
      }
    },
    warm: (timeoutMs) => library.whenReady(ESSENTIAL, timeoutMs),
    dispose: () => {
      disposed = true;
      ambience?.dispose();
      ambience = undefined;
      mixer?.dispose();
      mixer = null;
      library.dispose();
    },
  };
}
