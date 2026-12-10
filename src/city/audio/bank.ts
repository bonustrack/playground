import { type Channels, createRng, type Gen, hashName, trimChannels } from './dsp';
import { bed, type Bed, critter, type Critter, impulse, plane, type Space } from './recipes/ambience';
import { distant, gunshot, type GunClass, launcher, mechanism, type MechPart, ricochet, shell, whizz } from './recipes/guns';
import { type EngineKind, engineLoop, horn, type HornKind, road, rocketMotor, skid, starter } from './recipes/vehicles';
import {
  bump,
  cash,
  crash,
  door,
  explosion,
  farExplosion,
  footstep,
  type Ground,
  hurt,
  impact,
  jump,
  knockout,
  landing,
  marker,
  respawn,
  shatter,
  splashBig,
  tinnitus,
  ui,
} from './recipes/world';

export interface Rendered {
  channels: Channels;
  rate: number;
}

type Builder = (gen: Gen, part: string) => Channels;

type Quality = 'full' | 'mid' | 'half' | 'low';

interface Recipe {
  quality: Quality;
  build: Builder;
  loop?: boolean;
}

const RECIPES: Record<string, Recipe> = {
  gun: { quality: 'full', build: (gen, part) => (part === 'launcher' ? launcher(gen) : gunshot(gen, part as GunClass)) },
  far: { quality: 'low', build: (gen, part) => distant(gen, part as 'light' | 'heavy' | 'shotgun') },
  whizz: { quality: 'full', build: (gen, part) => whizz(gen, part === 'sonic') },
  ricochet: { quality: 'full', build: (gen) => ricochet(gen) },
  shell: { quality: 'full', build: (gen, part) => shell(gen, part === 'hull' ? 'hull' : 'brass') },
  mech: { quality: 'full', build: (gen, part) => mechanism(gen, part as MechPart) },
  step: { quality: 'mid', build: (gen, part) => footstep(gen, part as Ground) },
  land: { quality: 'mid', build: (gen, part) => landing(gen, part as Ground) },
  jump: { quality: 'mid', build: (gen) => jump(gen) },
  impact: { quality: 'full', build: (gen, part) => impact(gen, part as Ground) },
  boom: { quality: 'mid', build: (gen) => explosion(gen) },
  rumble: { quality: 'low', build: (gen) => farExplosion(gen) },
  tinnitus: { quality: 'low', build: (gen) => tinnitus(gen) },
  glass: { quality: 'full', build: (gen) => shatter(gen) },
  crash: { quality: 'mid', build: (gen) => crash(gen) },
  bump: { quality: 'mid', build: (gen) => bump(gen) },
  door: { quality: 'mid', build: (gen, part) => door(gen, part as 'car' | 'wood' | 'shop' | 'metal') },
  cash: { quality: 'full', build: (gen) => cash(gen) },
  marker: { quality: 'full', build: (gen, part) => marker(gen, part as 'hit' | 'head' | 'kill') },
  hurt: { quality: 'mid', build: (gen) => hurt(gen) },
  ko: { quality: 'mid', build: (gen) => knockout(gen) },
  respawn: { quality: 'mid', build: (gen) => respawn(gen) },
  ui: { quality: 'full', build: (gen, part) => ui(gen, part as 'click' | 'open' | 'close' | 'error' | 'alert') },
  splash: { quality: 'mid', build: (gen) => splashBig(gen) },
  engine: {
    quality: 'half',
    loop: true,
    build: (gen, part) => {
      const [kind, index] = part.split(':');
      return engineLoop(gen, (kind ?? 'sedan') as EngineKind, Number(index ?? 0));
    },
  },
  starter: { quality: 'half', build: (gen, part) => starter(gen, part as EngineKind) },
  horn: { quality: 'mid', build: (gen, part) => horn(gen, part as HornKind) },
  skid: { quality: 'mid', loop: true, build: (gen) => skid(gen) },
  road: { quality: 'low', loop: true, build: (gen) => road(gen) },
  rocketloop: { quality: 'mid', loop: true, build: (gen) => rocketMotor(gen) },
  bed: { quality: 'low', loop: true, build: (gen, part) => bed(gen, part as Bed) },
  critter: { quality: 'mid', build: (gen, part) => critter(gen, part as Critter) },
  plane: { quality: 'low', build: (gen) => plane(gen) },
  ir: { quality: 'full', loop: true, build: (gen, part) => impulse(gen, part as Space) },
};

function rateFor(quality: Quality, rate: number): number {
  if (quality === 'full') return rate;
  if (quality === 'half') return Math.round(rate / 2);
  if (quality === 'mid') return Math.min(rate, 32000);
  return 16000;
}

export function soundKey(name: string, variant: number): string {
  return `${name}#${variant}`;
}

export function renderSound(name: string, variant: number, rate: number): Rendered | null {
  const split = name.indexOf('.');
  const family = split < 0 ? name : name.slice(0, split);
  const part = split < 0 ? '' : name.slice(split + 1);
  const recipe = RECIPES[family];
  if (!recipe) return null;
  const actual = rateFor(recipe.quality, rate);
  const gen: Gen = { rate: actual, rng: createRng(hashName(name) + variant * 7919), variant };
  const channels = recipe.build(gen, part);
  return { channels: recipe.loop ? channels : trimChannels(channels, 0.0006), rate: actual };
}
