import {
  bandpass,
  between,
  brown,
  type Channels,
  fade,
  type Gen,
  glide,
  grains,
  highpass,
  jitter,
  loopify,
  lowpass,
  mix,
  normalize,
  normalizeRms,
  peak,
  pink,
  saturate,
  seconds,
  shape,
  white,
} from '../dsp';
import { click } from './parts';

export type EngineKind = 'sedan' | 'sport' | 'suv' | 'diesel' | 'v8';

export interface EngineProfile {
  cylinders: number;
  pattern: readonly number[];
  offsets: readonly number[];
  pipeHz: number;
  muffler: number;
  rasp: number;
  raspHz: number;
  clatter: number;
  drive: number;
  intake: number;
  idle: number;
  redline: number;
  rpms: readonly number[];
  gears: readonly number[];
}

export const ENGINES: Record<EngineKind, EngineProfile> = {
  sedan: {
    cylinders: 4,
    pattern: [1, 0.92, 0.97, 0.89],
    offsets: [0, 0.01, -0.01, 0.005],
    pipeHz: 150,
    muffler: 1900,
    rasp: 0.18,
    raspHz: 1700,
    clatter: 0,
    drive: 1.5,
    intake: 0.12,
    idle: 820,
    redline: 6200,
    rpms: [850, 1900, 3600, 5600],
    gears: [8.5, 14, 20, 26.5, 34],
  },
  sport: {
    cylinders: 6,
    pattern: [1, 0.95, 0.98, 0.93, 0.99, 0.92],
    offsets: [0, 0.01, 0, -0.01, 0.005, 0],
    pipeHz: 205,
    muffler: 4200,
    rasp: 0.5,
    raspHz: 2300,
    clatter: 0,
    drive: 2.3,
    intake: 0.18,
    idle: 950,
    redline: 7400,
    rpms: [950, 2200, 4200, 7000],
    gears: [9.5, 15.5, 21.5, 28, 36],
  },
  suv: {
    cylinders: 6,
    pattern: [1, 0.84, 0.95, 0.87, 0.97, 0.83],
    offsets: [0, 0.03, -0.02, 0.02, -0.03, 0.01],
    pipeHz: 118,
    muffler: 1500,
    rasp: 0.14,
    raspHz: 1300,
    clatter: 0,
    drive: 1.7,
    intake: 0.1,
    idle: 720,
    redline: 5800,
    rpms: [750, 1700, 3200, 5200],
    gears: [8, 13, 19, 25.5, 33],
  },
  diesel: {
    cylinders: 4,
    pattern: [1, 0.9, 0.95, 0.86],
    offsets: [0, 0.015, -0.01, 0.01],
    pipeHz: 104,
    muffler: 1300,
    rasp: 0.1,
    raspHz: 1100,
    clatter: 0.65,
    drive: 1.6,
    intake: 0.08,
    idle: 760,
    redline: 4300,
    rpms: [760, 1500, 2600, 3900],
    gears: [7, 11.5, 17, 23, 31],
  },
  v8: {
    cylinders: 8,
    pattern: [1, 0.62, 0.95, 1.08, 0.66, 0.98, 0.7, 0.6],
    offsets: [0, 0.04, -0.03, 0.02, 0.05, -0.02, 0.03, -0.04],
    pipeHz: 95,
    muffler: 1450,
    rasp: 0.22,
    raspHz: 1250,
    clatter: 0,
    drive: 2,
    intake: 0.12,
    idle: 650,
    redline: 6000,
    rpms: [650, 1600, 3100, 5400],
    gears: [9, 15, 22, 29, 38],
  },
};

export function engineLoop(gen: Gen, kind: EngineKind, index: number): Channels {
  const profile = ENGINES[kind];
  const rpm = profile.rpms[index] ?? profile.idle;
  const cycle = 120 / rpm;
  const firing = cycle / profile.cylinders;
  const cycles = Math.max(4, Math.round(1.1 / cycle));
  const overlapCycles = Math.max(1, Math.round(0.14 / cycle));
  const total = (cycles + overlapCycles) * cycle;
  const out = seconds(gen, total + 0.02);
  const rasp = seconds(gen, total + 0.02);
  const knock = seconds(gen, total + 0.02);
  const rise = Math.min(0.0024, firing * 0.17);
  const riseSamples = rise * gen.rate;
  const pulseLength = Math.ceil(rise * 9 * gen.rate);
  const raspTau = Math.min(0.0022, firing * 0.13);
  const raspFall = Math.exp(-1 / Math.max(1, raspTau * gen.rate));
  const load = index / Math.max(1, profile.rpms.length - 1);
  for (let round = 0; round < cycles + overlapCycles; round++) {
    for (let cylinder = 0; cylinder < profile.cylinders; cylinder++) {
      const offset = (profile.offsets[cylinder] ?? 0) + (gen.rng() - 0.5) * 0.03;
      const time = round * cycle + (cylinder + offset) * firing;
      const start = Math.round(time * gen.rate);
      const amplitude = (profile.pattern[cylinder] ?? 1) * jitter(gen, 1, 0.07);
      for (let sample = 0; sample < pulseLength && start + sample < out.length; sample++) {
        const tau = sample / riseSamples;
        out[start + sample] = (out[start + sample] ?? 0) + amplitude * tau * Math.exp(1 - tau);
      }
      let level = amplitude * (0.6 + load * 0.6);
      for (let sample = 0; sample < raspTau * 7 * gen.rate && start + sample < rasp.length; sample++) {
        rasp[start + sample] = (rasp[start + sample] ?? 0) + (gen.rng() * 2 - 1) * level;
        level *= raspFall;
      }
      if (profile.clatter > 0) {
        let knockLevel = amplitude;
        for (let sample = 0; sample < 0.003 * gen.rate && start + sample < knock.length; sample++) {
          knock[start + sample] = (knock[start + sample] ?? 0) + (gen.rng() * 2 - 1) * knockLevel;
          knockLevel *= 0.985;
        }
      }
    }
  }
  highpass(out, gen, 28);
  peak(out, gen, profile.pipeHz, 1.6, 9);
  peak(out, gen, profile.pipeHz * 2.1, 2, 4);
  lowpass(out, gen, profile.muffler, 0.8);
  lowpass(out, gen, profile.muffler * 1.3, 0.6);
  bandpass(rasp, gen, profile.raspHz, 1.1);
  mix(out, rasp, gen, 0, profile.rasp * 1.6);
  if (profile.clatter > 0) {
    highpass(knock, gen, 1800);
    lowpass(knock, gen, 6500);
    mix(out, knock, gen, 0, profile.clatter * 0.5);
  }
  const intake = white(gen, total + 0.02);
  bandpass(intake, gen, 1900 + load * 1400, 0.7);
  mix(out, intake, gen, 0, profile.intake * (0.25 + load * 0.75));
  saturate(out, profile.drive);
  highpass(out, gen, 30);
  const looped = loopify([out], gen, overlapCycles * cycle);
  return normalizeRms(looped, 0.22);
}

export function starter(gen: Gen, kind: EngineKind): Channels {
  const out = seconds(gen, 1.5);
  const crank = seconds(gen, 0.62);
  glide(crank, gen, 0, 0.62, between(gen, 240, 280), between(gen, 330, 380), 0.25, [1, 0.5, 0.3, 0.2], 1);
  const strokes = between(gen, 7.5, 9.5);
  for (let index = 0; index < crank.length; index++) {
    const phase = (index / gen.rate) * strokes;
    crank[index] = (crank[index] ?? 0) * (0.45 + 0.55 * Math.abs(Math.sin(Math.PI * phase)));
  }
  const grind = white(gen, 0.62, 0.3);
  bandpass(grind, gen, 1500, 1.2);
  mix(crank, grind, gen, 0, 0.6);
  shape(crank, gen, [
    [0, 0],
    [0.03, 1],
    [0.55, 0.9],
    [0.62, 0],
  ]);
  mix(out, crank, gen, 0, 0.8);
  click(out, gen, 0, 0.5, 0.3);
  const profile = ENGINES[kind];
  let time = 0.5;
  let rate = 9;
  for (let index = 0; index < 18; index++) {
    const pulse = seconds(gen, 0.06);
    glide(pulse, gen, 0, 0.05, profile.pipeHz * 1.6, profile.pipeHz * 0.8, 1, [1, 0.4, 0.2], 0.5);
    const strength = index < 6 ? 1.2 : Math.max(0.25, 1 - (index - 6) * 0.06);
    mix(out, pulse, gen, time, strength * 0.7);
    time += 1 / rate;
    rate = Math.min(profile.idle / 20, rate * 1.18);
  }
  lowpass(out, gen, profile.muffler * 1.2);
  saturate(out, 1.6);
  return normalize([fade(out, gen, 0, 0.25)], 0.8);
}

export type HornKind = 'car' | 'truck' | 'small';

export function horn(gen: Gen, kind: HornKind): Channels {
  const length = 0.62;
  const out = seconds(gen, length);
  const pairs: Record<HornKind, [number, number]> = { car: [415, 498], truck: [290, 352], small: [520, 625] };
  const [low, high] = pairs[kind];
  const harmonics = Array.from({ length: 14 }, (_, index) => 1 / (index + 1) ** 0.75);
  for (const [order, base] of [low, high].entries()) {
    const voice = seconds(gen, length);
    const pitch = jitter(gen, base, 0.01);
    let phase = gen.rng() * Math.PI * 2;
    for (let index = 0; index < voice.length; index++) {
      const t = index / gen.rate;
      phase += (Math.PI * 2 * pitch * (1 + 0.003 * Math.sin(Math.PI * 2 * 5.5 * t))) / gen.rate;
      let value = 0;
      for (let harmonic = 0; harmonic < harmonics.length; harmonic++)
        value += Math.sin(phase * (harmonic + 1)) * (harmonics[harmonic] ?? 0);
      voice[index] = value;
    }
    mix(out, voice, gen, 0, order === 0 ? 0.55 : 0.45);
  }
  saturate(out, 1.8);
  peak(out, gen, 2300, 1.2, 6);
  highpass(out, gen, 240);
  lowpass(out, gen, 6000);
  shape(out, gen, [
    [0, 0],
    [0.014, 1],
    [length - 0.05, 0.95],
    [length, 0],
  ]);
  return normalize([out], 0.8);
}

export function skid(gen: Gen): Channels {
  const length = 2.8;
  const overlap = 0.3;
  const out = seconds(gen, length + overlap);
  for (const [center, q, gain] of [
    [900, 6, 0.8],
    [1400, 8, 1],
    [2100, 5, 0.6],
  ] as const) {
    const band = white(gen, length + overlap);
    bandpass(band, gen, jitter(gen, center, 0.05), q);
    mix(out, band, gen, 0, gain);
  }
  let chatter = 1;
  let target = 1;
  for (let index = 0; index < out.length; index++) {
    if (gen.rng() < 30 / gen.rate) target = 0.55 + gen.rng() * 0.45;
    chatter += (target - chatter) * 0.004;
    out[index] = (out[index] ?? 0) * chatter;
  }
  let phase = 0;
  let wander = 0;
  const pitch = between(gen, 1050, 1250);
  for (let index = 0; index < out.length; index++) {
    wander += (gen.rng() - 0.5) * 0.0009;
    wander *= 0.9995;
    phase += (Math.PI * 2 * pitch * (1 + wander)) / gen.rate;
    out[index] = (out[index] ?? 0) + Math.sin(phase) * 0.12 + Math.sin(phase * 2) * 0.03;
  }
  grains(out, gen, 0, length + overlap, 400, 0.05, 0.0012);
  highpass(out, gen, 400);
  return normalizeRms(loopify([out], gen, overlap), 0.22);
}

export function road(gen: Gen): Channels {
  const length = 3;
  const overlap = 0.4;
  const out = pink(gen, length + overlap);
  mix(out, brown(gen, length + overlap), gen, 0, 0.9);
  bandpass(out, gen, 430, 0.45);
  lowpass(out, gen, 1700);
  let texture = 1;
  let target = 1;
  for (let index = 0; index < out.length; index++) {
    if (gen.rng() < 24 / gen.rate) target = 0.75 + gen.rng() * 0.25;
    texture += (target - texture) * 0.002;
    out[index] = (out[index] ?? 0) * texture;
  }
  return normalizeRms(loopify([out], gen, overlap), 0.2);
}

export function rocketMotor(gen: Gen): Channels {
  const length = 1.4;
  const overlap = 0.2;
  const out = white(gen, length + overlap);
  bandpass(out, gen, 2600, 0.7);
  const roar = brown(gen, length + overlap);
  lowpass(roar, gen, 500);
  mix(out, roar, gen, 0, 1.2);
  let flutter = 1;
  let target = 1;
  for (let index = 0; index < out.length; index++) {
    if (gen.rng() < 45 / gen.rate) target = 0.65 + gen.rng() * 0.35;
    flutter += (target - flutter) * 0.01;
    out[index] = (out[index] ?? 0) * flutter;
  }
  return normalizeRms(loopify([out], gen, overlap), 0.22);
}
