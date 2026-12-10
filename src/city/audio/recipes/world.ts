import {
  bandpass,
  between,
  brown,
  burst,
  type Channels,
  decay,
  fade,
  type Gen,
  glide,
  grains,
  highpass,
  jitter,
  lowpass,
  mix,
  mode,
  modes,
  normalize,
  pink,
  saturate,
  seconds,
  shape,
  sweep,
  tail,
  white,
} from '../dsp';
import { click, crunch, rustle, thud, tinks, whoosh } from './parts';

export type Ground =
  'asphalt' | 'concrete' | 'grass' | 'sand' | 'water' | 'wood' | 'tile' | 'carpet' | 'metal' | 'glass' | 'dirt' | 'flesh';

const STEP_LEVEL: Record<Ground, number> = {
  asphalt: 0.75,
  concrete: 0.8,
  grass: 0.55,
  sand: 0.5,
  water: 0.8,
  wood: 0.85,
  tile: 0.85,
  carpet: 0.42,
  metal: 0.9,
  glass: 0.85,
  dirt: 0.65,
  flesh: 0.55,
};

function heel(out: Float32Array, gen: Gen, at: number, amplitude: number, cutoff: number): void {
  const tick = burst(gen, 0.012, 0.00008, 0.0009);
  highpass(tick, gen, cutoff);
  mix(out, tick, gen, at, amplitude);
}

function bubbles(out: Float32Array, gen: Gen, at: number, count: number, amplitude: number): void {
  for (let index = 0; index < count; index++) {
    const start = at + gen.rng() * 0.12;
    const from = between(gen, 350, 700);
    glide(out, gen, start, between(gen, 0.02, 0.04), from, from * between(gen, 2, 3), amplitude * between(gen, 0.4, 1), [1], 0.6);
  }
}

function strike(out: Float32Array, gen: Gen, at: number, ground: Ground, force: number): void {
  switch (ground) {
    case 'concrete':
      heel(out, gen, at, 0.5 * force, 1800);
      thud(out, gen, at, jitter(gen, 140, 0.1), 0.012, 0.35 * force);
      crunch(out, gen, at + 0.002, 0.05, 2500, 0.1 * force, 3200);
      break;
    case 'asphalt':
      heel(out, gen, at, 0.3 * force, 1600);
      thud(out, gen, at, jitter(gen, 130, 0.1), 0.012, 0.35 * force);
      crunch(out, gen, at + 0.002, 0.06, 4200, 0.2 * force, 2600);
      break;
    case 'tile':
    case 'glass':
      heel(out, gen, at, 0.7 * force, 2500);
      mode(out, gen, at, jitter(gen, ground === 'glass' ? 3800 : 2400, 0.08), 0.007, 0.09 * force);
      thud(out, gen, at, jitter(gen, 165, 0.1), 0.01, 0.25 * force);
      break;
    case 'wood':
      thud(out, gen, at, jitter(gen, 110, 0.1), 0.02, 0.45 * force);
      modes(
        out,
        gen,
        at,
        [
          [180, 0.03, 1],
          [340, 0.02, 0.6],
          [520, 0.015, 0.4],
        ],
        0.15 * force,
        0.08,
      );
      heel(out, gen, at, 0.2 * force, 1500);
      break;
    case 'metal':
      thud(out, gen, at, jitter(gen, 120, 0.1), 0.012, 0.35 * force);
      modes(
        out,
        gen,
        at,
        [
          [310, 0.09, 1],
          [770, 0.06, 0.7],
          [1420, 0.045, 0.5],
          [2230, 0.03, 0.35],
        ],
        0.12 * force,
        0.08,
      );
      heel(out, gen, at, 0.3 * force, 2000);
      break;
    case 'grass':
    case 'flesh':
      rustle(out, gen, at, 0.14, 0.35 * force, 3200);
      thud(out, gen, at, jitter(gen, 90, 0.1), 0.01, 0.12 * force);
      crunch(out, gen, at, 0.06, 1500, 0.08 * force, 4500);
      break;
    case 'dirt':
      thud(out, gen, at, jitter(gen, 100, 0.1), 0.012, 0.3 * force);
      crunch(out, gen, at, 0.07, 5000, 0.35 * force, 1800);
      crunch(out, gen, at + 0.01, 0.04, 3000, 0.15 * force, 3500);
      break;
    case 'sand': {
      const hush = burst(gen, 0.16, 0.012, 0.04, 'pink');
      lowpass(hush, gen, 2200);
      mix(out, hush, gen, at, 0.5 * force);
      crunch(out, gen, at, 0.12, 9000, 0.3 * force, 1600);
      thud(out, gen, at, jitter(gen, 80, 0.1), 0.015, 0.15 * force);
      break;
    }
    case 'water': {
      const splash = burst(gen, 0.25, 0.004, 0.05);
      bandpass(splash, gen, jitter(gen, 1600, 0.1), 0.7);
      mix(out, splash, gen, at, 0.9 * force);
      bubbles(out, gen, at + 0.02, 3, 0.08 * force);
      const slosh = burst(gen, 0.25, 0.01, 0.06, 'pink');
      lowpass(slosh, gen, 500);
      mix(out, slosh, gen, at, 0.6 * force);
      break;
    }
    case 'carpet': {
      thud(out, gen, at, jitter(gen, 95, 0.1), 0.012, 0.4 * force);
      rustle(out, gen, at, 0.07, 0.1 * force, 1200);
      break;
    }
  }
}

export function footstep(gen: Gen, ground: Ground): Channels {
  const out = seconds(gen, 0.36);
  strike(out, gen, 0.002, ground, 1);
  const soft = ground === 'sand' || ground === 'water' || ground === 'grass' || ground === 'carpet';
  strike(out, gen, jitter(gen, 0.058, 0.18), ground, soft ? 0.3 : 0.45);
  lowpass(out, gen, 9000);
  highpass(out, gen, 45);
  return normalize([fade(out, gen, 0, 0.04)], STEP_LEVEL[ground]);
}

export function landing(gen: Gen, ground: Ground): Channels {
  const out = seconds(gen, 0.55);
  thud(out, gen, 0.002, jitter(gen, 78, 0.1), 0.03, 0.9);
  strike(out, gen, 0.002, ground, 1.4);
  strike(out, gen, jitter(gen, 0.022, 0.3), ground, 1);
  rustle(out, gen, 0, 0.18, 0.25, 1500);
  highpass(out, gen, 40);
  return normalize([fade(out, gen, 0, 0.05)], 0.9 * Math.max(0.6, STEP_LEVEL[ground]));
}

export function jump(gen: Gen): Channels {
  const out = seconds(gen, 0.35);
  crunch(out, gen, 0, 0.04, 3000, 0.25, 2600);
  rustle(out, gen, 0.01, 0.22, 0.5, 1300);
  whoosh(out, gen, 0.02, 0.2, 500, 1400, 0.12);
  return normalize([fade(out, gen, 0, 0.04)], 0.6);
}

export function impact(gen: Gen, ground: Ground): Channels {
  const out = seconds(gen, 0.6);
  const crack = (level: number, cutoff: number): void => {
    const tick = burst(gen, 0.012, 0.00005, 0.0015);
    highpass(tick, gen, cutoff);
    mix(out, tick, gen, 0, level);
  };
  const chip = (center: number, level: number): void => {
    const body = burst(gen, 0.06, 0.0002, 0.012);
    bandpass(body, gen, jitter(gen, center, 0.12), 1);
    mix(out, body, gen, 0, level);
  };
  switch (ground) {
    case 'concrete':
    case 'asphalt': {
      const hard = ground === 'concrete';
      crack(hard ? 1 : 0.8, 1500);
      chip(hard ? 3500 : 2300, 1.2);
      thud(out, gen, 0, hard ? 220 : 180, 0.008, hard ? 0.3 : 0.4);
      crunch(out, gen, 0.01, 0.35, hard ? 900 : 700, hard ? 0.35 : 0.3, hard ? 2800 : 2200);
      const dust = burst(gen, 0.3, 0.003, 0.07, 'pink');
      highpass(dust, gen, 2000);
      mix(out, dust, gen, 0, 0.3);
      break;
    }
    case 'tile':
      crack(1, 2000);
      chip(4200, 0.9);
      modes(
        out,
        gen,
        0,
        [
          [3100, 0.02, 1],
          [5200, 0.015, 0.6],
          [7400, 0.01, 0.4],
        ],
        0.25,
        0.1,
      );
      crunch(out, gen, 0.01, 0.25, 1200, 0.3, 4000);
      break;
    case 'metal':
      crack(0.8, 2500);
      modes(
        out,
        gen,
        0,
        [
          [1850, 0.09, 1],
          [2730, 0.07, 0.8],
          [4120, 0.05, 0.6],
          [5560, 0.035, 0.45],
          [7330, 0.025, 0.3],
        ],
        0.4,
        0.08,
      );
      thud(out, gen, 0, 300, 0.006, 0.2);
      break;
    case 'wood':
      modes(
        out,
        gen,
        0,
        [
          [420, 0.018, 1],
          [760, 0.012, 0.6],
          [1280, 0.008, 0.4],
        ],
        0.6,
        0.08,
      );
      chip(2000, 1);
      crunch(out, gen, 0.004, 0.12, 2500, 0.25, 4200);
      break;
    case 'glass':
      crack(1, 3000);
      for (let index = 0; index < 14; index++) {
        const frequency = between(gen, 2500, 9000);
        modes(
          out,
          gen,
          gen.rng() * 0.25,
          [
            [frequency, between(gen, 0.01, 0.04), 1],
            [frequency * 1.41, 0.01, 0.5],
          ],
          between(gen, 0.04, 0.12),
        );
      }
      grains(out, gen, 0.02, 0.35, 220, 0.15, 0.0006, 3);
      break;
    case 'grass':
    case 'dirt': {
      thud(out, gen, 0, ground === 'grass' ? 110 : 100, 0.012, 0.5);
      const soil = burst(gen, 0.12, 0.0005, 0.015);
      lowpass(soil, gen, 900);
      mix(out, soil, gen, 0, 0.8);
      crunch(out, gen, 0.005, 0.18, ground === 'grass' ? 1500 : 3000, 0.35, ground === 'grass' ? 3600 : 1500);
      break;
    }
    case 'sand': {
      const puff = burst(gen, 0.2, 0.001, 0.03, 'pink');
      lowpass(puff, gen, 1800);
      mix(out, puff, gen, 0, 1.2);
      crunch(out, gen, 0.005, 0.12, 9000, 0.3, 2400);
      break;
    }
    case 'water': {
      const splash = burst(gen, 0.2, 0.0006, 0.035);
      bandpass(splash, gen, 2200, 0.8);
      mix(out, splash, gen, 0, 1.4);
      bubbles(out, gen, 0.01, 4, 0.12);
      glide(out, gen, 0.004, 0.03, 900, 300, 0.25, [1], 1);
      break;
    }
    case 'carpet':
      thud(out, gen, 0, 120, 0.01, 0.7);
      rustle(out, gen, 0, 0.06, 0.2, 1500);
      break;
    case 'flesh': {
      thud(out, gen, 0, jitter(gen, 110, 0.1), 0.02, 0.9);
      const smack = burst(gen, 0.1, 0.0003, 0.018, 'pink');
      lowpass(smack, gen, 1400);
      mix(out, smack, gen, 0, 1.6);
      const squelch = burst(gen, 0.06, 0.001, 0.02);
      bandpass(squelch, gen, 700, 2);
      mix(out, squelch, gen, 0.004, 0.5);
      break;
    }
  }
  highpass(out, gen, 50);
  return normalize([fade(out, gen, 0, 0.05)], 0.9);
}

export function explosion(gen: Gen): Channels {
  const length = 3.1;
  const sub = seconds(gen, length);
  glide(sub, gen, 0, 1.4, jitter(gen, 72, 0.08), 26, 1, [1, 0.35, 0.12], 0.35);
  decay(sub, gen, 0.003, jitter(gen, 0.34, 0.1));
  saturate(sub, 2.2);
  const channels = [seconds(gen, length), seconds(gen, length)];
  for (const [side, out] of channels.entries()) {
    mix(out, sub, gen, 0, 1.15);
    const blast = burst(gen, 0.5, 0.00025, 0.022);
    sweep(blast, gen, 'lowpass', 12000, 1800, 0.12, 0.7);
    mix(out, blast, gen, side * 0.0006, 1.1);
    const roar = white(gen, 2.2, 0.5);
    const rumble = brown(gen, 2.2, 1);
    mix(roar, rumble, gen, 0, 1);
    decay(roar, gen, 0.005, jitter(gen, 0.42, 0.12));
    sweep(roar, gen, 'lowpass', 3200, 230, 1.3, 0.7);
    mix(out, roar, gen, 0, 1.1);
    const crackle = seconds(gen, 1.6);
    grains(crackle, gen, 0.04, 1.4, 220, 0.6, 0.0016, 3);
    highpass(crackle, gen, 1400);
    mix(out, crackle, gen, 0, 0.5);
    const debris = seconds(gen, length);
    grains(debris, gen, 0.45, 2.4, 70, 0.4, 0.003, 2.2);
    bandpass(debris, gen, jitter(gen, 3200, 0.2), 0.8);
    mix(out, debris, gen, 0, 0.6);
    for (let index = 0; index < 7; index++) {
      const at = between(gen, 0.5, 2.1);
      const chunk = burst(gen, 0.08, 0.0006, between(gen, 0.006, 0.014));
      lowpass(chunk, gen, between(gen, 900, 2400));
      mix(out, chunk, gen, at, between(gen, 0.12, 0.3) * Math.exp(-(at - 0.5)));
    }
    mix(out, tail(gen, length, 0.9, 260, 1), gen, 0.06, 0.9);
    saturate(out, 1.6);
    fade(out, gen, 0, 0.4);
  }
  return normalize(channels, 0.97);
}

export function farExplosion(gen: Gen): Channels {
  const length = 4.2;
  const channels = [seconds(gen, length), seconds(gen, length)];
  const thump = seconds(gen, 1.2);
  glide(thump, gen, 0, 1.2, 60, 28, 1, [1, 0.3], 0.4);
  decay(thump, gen, 0.012, 0.32);
  for (const [side, out] of channels.entries()) {
    mix(out, thump, gen, 0, 1);
    const body = burst(gen, 1.6, 0.006, 0.18, 'brown');
    lowpass(body, gen, 700);
    mix(out, body, gen, side * 0.002, 1.6);
    let time = between(gen, 0.15, 0.3);
    for (let index = 0; index < 10; index++) {
      const echo = burst(gen, 1, 0.02, between(gen, 0.08, 0.2), 'brown');
      lowpass(echo, gen, 520 / (1 + time));
      mix(out, echo, gen, time, 0.9 * Math.exp(-time / 0.9) * between(gen, 0.5, 1.1));
      time += between(gen, 0.12, 0.35);
    }
    mix(out, tail(gen, length, 1.2, 220, 1), gen, 0.1, 1.1);
    fade(out, gen, 0, 0.5);
  }
  return normalize(channels, 0.9);
}

export function tinnitus(gen: Gen): Channels {
  const out = seconds(gen, 3.6);
  const base = jitter(gen, 4100, 0.05);
  for (let index = 0; index < out.length; index++) {
    const t = index / gen.rate;
    out[index] = Math.sin(Math.PI * 2 * base * t) + 0.6 * Math.sin(Math.PI * 2 * (base + 3.1) * t);
  }
  shape(out, gen, [
    [0, 0],
    [0.12, 1],
    [0.8, 0.7],
    [3.6, 0],
  ]);
  return normalize([out], 0.5);
}

export function shatter(gen: Gen): Channels {
  const length = 1.7;
  const out = seconds(gen, length);
  const crack = burst(gen, 0.02, 0.00004, 0.004);
  highpass(crack, gen, 3000);
  mix(out, crack, gen, 0, 1);
  thud(out, gen, 0, 140, 0.015, 0.4);
  const shards = Math.round(between(gen, 40, 60));
  for (let index = 0; index < shards; index++) {
    const at = 0.005 + gen.rng() ** 2.2 * 1.2;
    const frequency = between(gen, 2200, 9500);
    const level = between(gen, 0.05, 0.2) * Math.exp(-at * 1.4);
    const transient = burst(gen, 0.004, 0.00003, 0.0003);
    highpass(transient, gen, 3000);
    mix(out, transient, gen, at, level * 2);
    modes(
      out,
      gen,
      at,
      [
        [frequency, between(gen, 0.008, 0.045), 1],
        [frequency * between(gen, 1.3, 1.6), 0.012, 0.5],
      ],
      level,
    );
  }
  grains(out, gen, 0.01, 1.2, 380, 0.18, 0.0005, 2.5);
  highpass(out, gen, 120);
  return normalize([fade(out, gen, 0, 0.2)], 0.9);
}

export function crash(gen: Gen): Channels {
  const length = 1.5;
  const out = seconds(gen, length);
  thud(out, gen, 0, jitter(gen, 62, 0.1), 0.08, 1);
  const smash = burst(gen, 0.5, 0.0005, 0.05);
  lowpass(smash, gen, 2400);
  mix(out, smash, gen, 0, 1.3);
  crunch(out, gen, 0.004, 0.45, 2600, 0.8, 2200);
  crunch(out, gen, 0.01, 0.3, 1800, 0.5, 900);
  modes(
    out,
    gen,
    0.003,
    [
      [jitter(gen, 180, 0.1), 0.2, 1],
      [jitter(gen, 430, 0.1), 0.15, 0.7],
      [jitter(gen, 910, 0.1), 0.1, 0.5],
      [jitter(gen, 1530, 0.1), 0.08, 0.4],
      [jitter(gen, 2650, 0.1), 0.05, 0.3],
    ],
    0.25,
  );
  const scrape = white(gen, 0.6);
  bandpass(scrape, gen, jitter(gen, 1500, 0.2), 1.5);
  let level = 0.6;
  for (let index = 0; index < scrape.length; index++) {
    if (gen.rng() < 0.002) level = 0.3 + gen.rng() * 0.7;
    scrape[index] = (scrape[index] ?? 0) * level;
  }
  shape(scrape, gen, [
    [0, 0],
    [0.03, 1],
    [0.6, 0],
  ]);
  mix(out, scrape, gen, 0.05, 0.5);
  for (let index = 0; index < 6; index++) {
    const at = between(gen, 0.1, 0.9);
    click(out, gen, at, between(gen, 0.3, 0.8), between(gen, 0.08, 0.25) * Math.exp(-at * 2));
  }
  saturate(out, 1.8);
  return normalize([fade(out, gen, 0, 0.25)], 0.95);
}

export function bump(gen: Gen): Channels {
  const out = seconds(gen, 0.45);
  thud(out, gen, 0, jitter(gen, 110, 0.12), 0.025, 1);
  const smack = burst(gen, 0.12, 0.0006, 0.015, 'pink');
  lowpass(smack, gen, 900);
  mix(out, smack, gen, 0, 1.2);
  click(out, gen, 0.003, 0.7, 0.3);
  return normalize([fade(out, gen, 0, 0.05)], 0.85);
}

export function door(gen: Gen, kind: 'car' | 'wood' | 'shop' | 'metal'): Channels {
  const length = kind === 'shop' ? 1.8 : 0.9;
  const out = seconds(gen, length);
  if (kind === 'car') {
    click(out, gen, 0, 0.55, 0.25);
    thud(out, gen, 0.014, jitter(gen, 85, 0.08), 0.05, 1);
    modes(
      out,
      gen,
      0.014,
      [
        [210, 0.06, 1],
        [430, 0.04, 0.5],
        [760, 0.03, 0.3],
      ],
      0.25,
      0.06,
    );
    modes(
      out,
      gen,
      0.016,
      [
        [2600, 0.02, 1],
        [3900, 0.015, 0.6],
      ],
      0.03,
      0.1,
    );
    click(out, gen, 0.02, 0.75, 0.3);
  } else if (kind === 'metal') {
    thud(out, gen, 0, 95, 0.05, 0.9);
    modes(
      out,
      gen,
      0,
      [
        [240, 0.25, 1],
        [610, 0.18, 0.7],
        [1180, 0.12, 0.5],
        [1960, 0.08, 0.35],
      ],
      0.3,
      0.06,
    );
    click(out, gen, 0.002, 0.8, 0.4);
  } else {
    click(out, gen, 0, 0.35, 0.35);
    click(out, gen, 0.05, 0.3, 0.2);
    const creak = seconds(gen, 0.3);
    glide(creak, gen, 0, 0.28, between(gen, 280, 340), between(gen, 420, 520), 0.25, [1, 0.6, 0.4, 0.3], 1);
    let rough = 1;
    for (let index = 0; index < creak.length; index++) {
      if (gen.rng() < 0.01) rough = 0.3 + gen.rng() * 0.7;
      creak[index] = (creak[index] ?? 0) * rough;
    }
    bandpass(creak, gen, 900, 0.8);
    mix(out, creak, gen, 0.08, kind === 'shop' ? 0.4 : 0.8);
    thud(out, gen, 0.42, jitter(gen, 100, 0.08), 0.03, 0.6);
    click(out, gen, 0.425, 0.5, 0.35);
    if (kind === 'shop') {
      const ring = (at: number, level: number): void => {
        modes(
          out,
          gen,
          at,
          [
            [2650, 0.55, 1],
            [4870, 0.35, 0.55],
            [6930, 0.22, 0.35],
            [1720, 0.4, 0.25],
          ],
          level,
          0.01,
        );
      };
      ring(0.02, 0.12);
      ring(0.19, 0.08);
      ring(0.33, 0.05);
    }
  }
  highpass(out, gen, 40);
  return normalize([fade(out, gen, 0, 0.1)], 0.85);
}

export function cash(gen: Gen): Channels {
  const out = seconds(gen, 0.55);
  const paper = white(gen, 0.22);
  bandpass(paper, gen, 3800, 0.7);
  let level = 0.5;
  for (let index = 0; index < paper.length; index++) {
    if (gen.rng() < 0.004) level = 0.2 + gen.rng() * 0.8;
    paper[index] = (paper[index] ?? 0) * level;
  }
  shape(paper, gen, [
    [0, 0],
    [0.03, 1],
    [0.22, 0],
  ]);
  mix(out, paper, gen, 0, 0.9);
  tinks(
    out,
    gen,
    0.1,
    [
      [jitter(gen, 3600, 0.1), 0.06, 1],
      [jitter(gen, 5900, 0.1), 0.04, 0.6],
      [jitter(gen, 8200, 0.1), 0.025, 0.35],
    ],
    3,
    0.3,
    0.07,
  );
  return normalize([fade(out, gen, 0, 0.05)], 0.75);
}

export function marker(gen: Gen, kind: 'hit' | 'head' | 'kill'): Channels {
  const out = seconds(gen, kind === 'kill' ? 0.45 : 0.18);
  if (kind === 'kill') {
    thud(out, gen, 0, 140, 0.04, 0.8);
    click(out, gen, 0.002, 0.6, 0.5);
    mode(out, gen, 0.002, 920, 0.08, 0.08);
  } else {
    const tick = burst(gen, 0.01, 0.00003, 0.0008);
    highpass(tick, gen, 4000);
    mix(out, tick, gen, 0, 0.6);
    mode(out, gen, 0, kind === 'head' ? 3400 : 2600, kind === 'head' ? 0.035 : 0.012, 0.5);
    mode(out, gen, 0, kind === 'head' ? 6100 : 5200, 0.008, 0.18);
  }
  return normalize([fade(out, gen, 0, 0.03)], 0.7);
}

export function hurt(gen: Gen): Channels {
  const out = seconds(gen, 0.4);
  thud(out, gen, 0, jitter(gen, 95, 0.1), 0.03, 1);
  const smack = burst(gen, 0.1, 0.0003, 0.02, 'pink');
  lowpass(smack, gen, 1500);
  mix(out, smack, gen, 0, 1.5);
  const air = burst(gen, 0.2, 0.004, 0.04, 'pink');
  bandpass(air, gen, 700, 0.8);
  mix(out, air, gen, 0.01, 0.6);
  return normalize([fade(out, gen, 0, 0.05)], 0.85);
}

export function knockout(gen: Gen): Channels {
  const out = seconds(gen, 1.2);
  thud(out, gen, 0, 70, 0.08, 1);
  rustle(out, gen, 0, 0.3, 0.5, 1200);
  strike(out, gen, 0.02, 'concrete', 1.5);
  thud(out, gen, 0.16, 90, 0.04, 0.45);
  rustle(out, gen, 0.16, 0.2, 0.2, 1000);
  lowpass(out, gen, 5000);
  return normalize([fade(out, gen, 0, 0.2)], 0.9);
}

export function respawn(gen: Gen): Channels {
  const out = seconds(gen, 0.9);
  const rush = pink(gen, 0.75);
  sweep(rush, gen, 'bandpass', 380, 2800, 0.7, 0.9);
  shape(rush, gen, [
    [0, 0],
    [0.62, 1],
    [0.75, 0],
  ]);
  mix(out, rush, gen, 0, 3);
  thud(out, gen, 0.62, 80, 0.06, 0.5);
  return normalize([fade(out, gen, 0, 0.1)], 0.6);
}

export function ui(gen: Gen, kind: 'click' | 'open' | 'close' | 'error' | 'alert'): Channels {
  const out = seconds(gen, kind === 'alert' ? 0.45 : 0.3);
  if (kind === 'alert') {
    const squelch = burst(gen, 0.12, 0.002, 0.035);
    bandpass(squelch, gen, 1800, 0.9);
    mix(out, squelch, gen, 0, 1.4);
    for (const [at, pitch] of [
      [0.11, 1150],
      [0.17, 1450],
    ] as const) {
      const beep = seconds(gen, 0.05);
      for (let index = 0; index < beep.length; index++) {
        const phase = (Math.PI * 2 * pitch * index) / gen.rate;
        beep[index] = Math.sin(phase) + Math.sin(phase * 3) / 3 + Math.sin(phase * 5) / 5;
      }
      fade(beep, gen, 0.004, 0.01);
      mix(out, beep, gen, at, 0.22);
    }
    const tail = burst(gen, 0.1, 0.002, 0.02);
    bandpass(tail, gen, 2200, 1.2);
    mix(out, tail, gen, 0.23, 0.6);
    lowpass(out, gen, 3600);
    highpass(out, gen, 300);
  } else if (kind === 'error') {
    thud(out, gen, 0, 180, 0.03, 0.8);
    thud(out, gen, 0.09, 160, 0.03, 0.7);
  } else {
    const tick = burst(gen, 0.01, 0.00004, 0.0006);
    highpass(tick, gen, 3000);
    mix(out, tick, gen, kind === 'click' ? 0 : 0.1, 0.4);
    mode(out, gen, kind === 'click' ? 0 : 0.1, kind === 'close' ? 1500 : 1800, 0.008, 0.35);
    if (kind !== 'click') whoosh(out, gen, 0, 0.14, kind === 'open' ? 600 : 2400, kind === 'open' ? 2400 : 600, 0.12);
  }
  return normalize([fade(out, gen, 0, 0.03)], 0.5);
}

export function splashBig(gen: Gen): Channels {
  const out = seconds(gen, 1.4);
  const splash = burst(gen, 0.9, 0.003, 0.12);
  bandpass(splash, gen, 1400, 0.6);
  mix(out, splash, gen, 0, 1.2);
  const body = burst(gen, 0.9, 0.006, 0.15, 'brown');
  lowpass(body, gen, 400);
  mix(out, body, gen, 0, 1.2);
  bubbles(out, gen, 0.05, 10, 0.12);
  grains(out, gen, 0.15, 1, 260, 0.12, 0.0008, 2);
  return normalize([fade(out, gen, 0, 0.3)], 0.85);
}
