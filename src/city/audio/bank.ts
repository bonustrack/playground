import { harborCall, harborLoop, impulse } from './recipes/harbor';
import { type Channels, createRng, type Gen, hashName, trimChannels } from './dsp';
import { distant, gunshot, type GunClass, mechanism, type MechPart, ricochet, shell, whizz } from './recipes/guns';
import { footstep, type Ground, hurt, impact, jump, knockout, landing, marker, respawn, ui } from './recipes/world';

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
  ir: { quality: 'full', build: impulse, loop: true },
  bed: { quality: 'low', build: harborLoop, loop: true },
  port: { quality: 'low', build: harborCall },
  gun: { quality: 'full', build: (gen, part) => gunshot(gen, part as GunClass) },
  far: { quality: 'low', build: (gen, part) => distant(gen, part as 'light' | 'heavy' | 'shotgun') },
  whizz: { quality: 'full', build: (gen, part) => whizz(gen, part === 'sonic') },
  ricochet: { quality: 'full', build: (gen) => ricochet(gen) },
  shell: { quality: 'full', build: (gen, part) => shell(gen, part === 'hull' ? 'hull' : 'brass') },
  mech: { quality: 'full', build: (gen, part) => mechanism(gen, part as MechPart) },
  step: { quality: 'mid', build: (gen, part) => footstep(gen, part as Ground) },
  land: { quality: 'mid', build: (gen, part) => landing(gen, part as Ground) },
  jump: { quality: 'mid', build: (gen) => jump(gen) },
  impact: { quality: 'full', build: (gen, part) => impact(gen, part as Ground) },
  marker: { quality: 'full', build: (gen, part) => marker(gen, part as 'hit' | 'head' | 'kill') },
  hurt: { quality: 'mid', build: (gen) => hurt(gen) },
  ko: { quality: 'mid', build: (gen) => knockout(gen) },
  respawn: { quality: 'mid', build: (gen) => respawn(gen) },
  ui: { quality: 'full', build: (gen, part) => ui(gen, part as 'click' | 'open' | 'close' | 'error' | 'alert') },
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
