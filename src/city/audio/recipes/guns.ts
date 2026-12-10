import {
  bandpass,
  between,
  burst,
  type Channels,
  decay,
  echoes,
  fade,
  type Gen,
  glide,
  highpass,
  jitter,
  lowpass,
  mix,
  mode,
  modes,
  normalize,
  peak,
  pink,
  punch,
  saturate,
  seconds,
  shape,
  sweep,
  tail,
  white,
} from '../dsp';
import { click, rustle, slide, thud, tinks, whoosh } from './parts';

export type GunClass = 'pistol' | 'magnum' | 'smg' | 'rifle' | 'shotgun' | 'sniper' | 'lmg' | 'silenced';

interface GunProfile {
  length: number;
  crack: number;
  crackMs: number;
  snap: number;
  snapHz: number;
  blast: number;
  blastTau: number;
  blastFrom: number;
  blastTo: number;
  boom: number;
  boomHz: number;
  boomTau: number;
  bodyHz: number;
  bodyGain: number;
  drive: number;
  room: number;
  roomTau: number;
}

const PROFILES: Record<GunClass, GunProfile> = {
  pistol: {
    length: 0.7,
    crack: 0.22,
    crackMs: 0.35,
    snap: 0.9,
    snapHz: 3200,
    blast: 1,
    blastTau: 0.011,
    blastFrom: 9000,
    blastTo: 1600,
    boom: 0.45,
    boomHz: 150,
    boomTau: 0.045,
    bodyHz: 950,
    bodyGain: 5,
    drive: 2.6,
    room: 0.22,
    roomTau: 0.08,
  },
  magnum: {
    length: 0.95,
    crack: 0.45,
    crackMs: 0.45,
    snap: 1,
    snapHz: 2600,
    blast: 1.25,
    blastTau: 0.019,
    blastFrom: 10000,
    blastTo: 1300,
    boom: 0.7,
    boomHz: 104,
    boomTau: 0.08,
    bodyHz: 620,
    bodyGain: 5,
    drive: 3.2,
    room: 0.32,
    roomTau: 0.11,
  },
  smg: {
    length: 0.5,
    crack: 0.2,
    crackMs: 0.3,
    snap: 0.85,
    snapHz: 3600,
    blast: 0.9,
    blastTau: 0.008,
    blastFrom: 9000,
    blastTo: 1900,
    boom: 0.4,
    boomHz: 165,
    boomTau: 0.032,
    bodyHz: 1150,
    bodyGain: 4,
    drive: 2.4,
    room: 0.17,
    roomTau: 0.06,
  },
  rifle: {
    length: 0.8,
    crack: 0.85,
    crackMs: 0.5,
    snap: 1,
    snapHz: 3000,
    blast: 1.1,
    blastTau: 0.014,
    blastFrom: 12000,
    blastTo: 2200,
    boom: 0.55,
    boomHz: 115,
    boomTau: 0.055,
    bodyHz: 720,
    bodyGain: 4,
    drive: 3,
    room: 0.28,
    roomTau: 0.1,
  },
  shotgun: {
    length: 1.05,
    crack: 0,
    crackMs: 0,
    snap: 0.8,
    snapHz: 2200,
    blast: 1.45,
    blastTau: 0.028,
    blastFrom: 7000,
    blastTo: 800,
    boom: 0.9,
    boomHz: 72,
    boomTau: 0.12,
    bodyHz: 320,
    bodyGain: 6,
    drive: 3.4,
    room: 0.42,
    roomTau: 0.15,
  },
  sniper: {
    length: 1.3,
    crack: 1.25,
    crackMs: 0.8,
    snap: 1.1,
    snapHz: 2800,
    blast: 1.5,
    blastTau: 0.024,
    blastFrom: 14000,
    blastTo: 1400,
    boom: 1.0,
    boomHz: 62,
    boomTau: 0.16,
    bodyHz: 420,
    bodyGain: 5,
    drive: 3.6,
    room: 0.5,
    roomTau: 0.22,
  },
  lmg: {
    length: 0.7,
    crack: 0.9,
    crackMs: 0.55,
    snap: 1,
    snapHz: 2700,
    blast: 1.2,
    blastTau: 0.016,
    blastFrom: 11000,
    blastTo: 1800,
    boom: 0.6,
    boomHz: 95,
    boomTau: 0.065,
    bodyHz: 560,
    bodyGain: 4,
    drive: 3,
    room: 0.3,
    roomTau: 0.11,
  },
  silenced: {
    length: 0.45,
    crack: 0,
    crackMs: 0,
    snap: 0.6,
    snapHz: 2200,
    blast: 0.3,
    blastTau: 0.006,
    blastFrom: 3500,
    blastTo: 900,
    boom: 0.35,
    boomHz: 190,
    boomTau: 0.02,
    bodyHz: 1400,
    bodyGain: 3,
    drive: 1.6,
    room: 0.06,
    roomTau: 0.04,
  },
};

function cycling(out: Float32Array, gen: Gen, kind: GunClass): void {
  if (kind === 'pistol' || kind === 'silenced') {
    click(out, gen, 0.022, 0.3, kind === 'silenced' ? 0.16 : 0.07);
    click(out, gen, 0.041, 0.36, kind === 'silenced' ? 0.2 : 0.09);
  } else if (kind === 'smg') {
    click(out, gen, 0.016, 0.3, 0.06);
    click(out, gen, 0.03, 0.36, 0.06);
  } else if (kind === 'rifle' || kind === 'lmg') {
    click(out, gen, 0.018, 0.45, 0.06);
    slide(out, gen, 0.019, 0.02, 0.03, 1.1);
    click(out, gen, 0.046, 0.52, 0.08);
    mode(out, gen, 0.02, jitter(gen, 920, 0.05), 0.03, 0.01);
  } else if (kind === 'magnum') click(out, gen, 0.014, 0.15, 0.03);
}

export function gunshot(gen: Gen, kind: GunClass): Channels {
  const p = PROFILES[kind];
  const transient = seconds(gen, p.length);
  if (p.crack > 0) {
    const span = Math.max(3, Math.round((p.crackMs / 1000) * gen.rate * jitter(gen, 1, 0.1)));
    for (let index = 0; index < span; index++) transient[index] = (transient[index] ?? 0) + p.crack * (1 - (2 * index) / (span - 1));
  }
  const snap = burst(gen, 0.02, 0.00005, 0.0012);
  bandpass(snap, gen, jitter(gen, p.snapHz, 0.1), 0.7);
  highpass(snap, gen, 900);
  mix(transient, snap, gen, 0, p.snap * 2.2);
  const blast = burst(gen, p.blastTau * 9, 0.00015, jitter(gen, p.blastTau, 0.12));
  sweep(blast, gen, 'lowpass', p.blastFrom, p.blastTo, p.blastTau * 5, 0.8);
  highpass(blast, gen, 140);
  mix(transient, blast, gen, 0, p.blast);
  normalize([transient], 1);
  const body = seconds(gen, p.length);
  const kickTau = Math.min(p.boomTau, 0.05);
  const kick = seconds(gen, Math.min(p.length, kickTau * 9));
  glide(kick, gen, 0, kick.length / gen.rate, p.boomHz * 2.4, jitter(gen, p.boomHz, 0.06), 1, [1, 0.25, 0.08], 0.25);
  decay(kick, gen, 0.0012, jitter(gen, kickTau, 0.12));
  mix(body, kick, gen, 0, 1);
  const rumble = burst(gen, Math.min(p.length, p.boomTau * 7), 0.002, p.boomTau * 1.4, 'brown');
  lowpass(rumble, gen, p.boomHz * 3.5);
  normalize([rumble], 1);
  mix(body, rumble, gen, 0, 0.7);
  normalize([body], 1);
  const out = transient;
  mix(out, body, gen, 0, p.boom);
  peak(out, gen, p.bodyHz, 1.1, p.bodyGain);
  punch(out, gen, p.drive, 0.012);
  echoes(
    out,
    gen,
    [
      [0.0045, 0.3],
      [0.011, 0.16],
    ],
    5000,
  );
  mix(out, tail(gen, p.length, p.roomTau, 3800, 1), gen, 0.004, p.room * 0.5);
  cycling(out, gen, kind);
  return normalize([fade(out, gen, 0, 0.04)], 0.95);
}

export function launcher(gen: Gen): Channels {
  const out = seconds(gen, 2.2);
  const blast = burst(gen, 0.4, 0.0003, 0.03);
  sweep(blast, gen, 'lowpass', 6000, 700, 0.15, 0.8);
  mix(out, blast, gen, 0, 1);
  const boom = seconds(gen, 0.6);
  glide(boom, gen, 0, 0.6, 150, 55, 1, [1, 0.3, 0.1], 0.3);
  decay(boom, gen, 0.002, 0.09);
  mix(out, boom, gen, 0, 1.2);
  saturate(out, 2.6);
  const motor = white(gen, 2);
  sweep(motor, gen, 'bandpass', 3200, 700, 1.8, 0.9);
  shape(motor, gen, [
    [0, 0],
    [0.04, 1],
    [0.4, 0.75],
    [1.9, 0],
  ]);
  mix(out, motor, gen, 0.01, 1.2);
  mix(out, tail(gen, 2.2, 0.25, 2500, 1), gen, 0.005, 0.35);
  return normalize([fade(out, gen, 0, 0.1)], 0.95);
}

export function distant(gen: Gen, weight: 'light' | 'heavy' | 'shotgun'): Channels {
  const length = 2.6;
  const left = seconds(gen, length);
  const right = seconds(gen, length);
  const heavy = weight !== 'light';
  const pop = (): Float32Array => {
    const body = burst(gen, 0.3, 0.0015, heavy ? 0.02 : 0.012);
    lowpass(body, gen, weight === 'light' ? 2400 : weight === 'shotgun' ? 1300 : 1800, 0.9);
    highpass(body, gen, 90);
    const thump = seconds(gen, 0.3);
    glide(thump, gen, 0, 0.3, heavy ? 130 : 170, heavy ? 70 : 90, 1, [1, 0.3]);
    decay(thump, gen, 0.002, heavy ? 0.07 : 0.035);
    mix(body, thump, gen, 0, heavy ? 0.9 : 0.5);
    return body;
  };
  const first = pop();
  mix(left, first, gen, 0, 1);
  mix(right, first, gen, 0.0004, 1);
  let time = between(gen, 0.06, 0.12);
  for (let index = 0; index < 14; index++) {
    const echo = pop();
    lowpass(echo, gen, 1600 / (1 + time * 2.5));
    const gain = 0.55 * Math.exp(-time / 0.5) * between(gen, 0.5, 1.1);
    const pan = gen.rng();
    mix(left, echo, gen, time, gain * (1 - pan * 0.7));
    mix(right, echo, gen, time + 0.0003, gain * (0.3 + pan * 0.7));
    time += between(gen, 0.04, 0.16) * (1 + index * 0.08);
  }
  mix(left, tail(gen, length, 0.55, 500, 1), gen, 0.02, 0.25);
  mix(right, tail(gen, length, 0.55, 500, 1), gen, 0.02, 0.25);
  fade(left, gen, 0, 0.3);
  fade(right, gen, 0, 0.3);
  return normalize([left, right], 0.9);
}

export function whizz(gen: Gen, supersonic: boolean): Channels {
  const out = seconds(gen, 0.4);
  if (supersonic) {
    const span = Math.round(0.00028 * gen.rate);
    for (let index = 0; index <= span; index++) out[index] = (out[index] ?? 0) + 1 - (2 * index) / span;
  }
  const hiss = white(gen, 0.3);
  sweep(hiss, gen, 'bandpass', jitter(gen, 4200, 0.15), jitter(gen, 1700, 0.15), 0.22, 2.5);
  shape(hiss, gen, [
    [0, 0],
    [0.05, 1],
    [0.09, 0.8],
    [0.25, 0],
  ]);
  mix(out, hiss, gen, supersonic ? 0.002 : 0, supersonic ? 1.6 : 2.4);
  return normalize([out], 0.9);
}

export function ricochet(gen: Gen): Channels {
  const out = seconds(gen, 0.9);
  const hit = burst(gen, 0.01, 0.00005, 0.0007);
  highpass(hit, gen, 2500);
  mix(out, hit, gen, 0, 0.8);
  modes(
    out,
    gen,
    0,
    [
      [jitter(gen, 2300, 0.2), 0.02, 1],
      [jitter(gen, 3900, 0.2), 0.015, 0.6],
    ],
    0.25,
  );
  const duration = between(gen, 0.45, 0.75);
  const from = between(gen, 3200, 4600);
  const to = between(gen, 900, 1600);
  const start = Math.round(0.008 * gen.rate);
  const wobble = between(gen, 18, 34);
  const length = Math.round(duration * gen.rate);
  let phase = 0;
  for (let index = 0; index < length && start + index < out.length; index++) {
    const t = index / length;
    const frequency = from * (to / from) ** (t ** 0.7) * (1 + 0.025 * Math.sin((Math.PI * 2 * wobble * index) / gen.rate));
    phase += (Math.PI * 2 * frequency) / gen.rate;
    const envelope = Math.min(1, index / (0.01 * gen.rate)) * (1 - t) ** 1.6;
    out[start + index] = (out[start + index] ?? 0) + (Math.sin(phase) + 0.18 * Math.sin(2 * phase)) * envelope * 0.35;
  }
  const air = white(gen, duration);
  sweep(air, gen, 'bandpass', from, to, duration, 6);
  shape(air, gen, [
    [0, 0],
    [0.01, 1],
    [duration, 0],
  ]);
  mix(out, air, gen, 0.008, 0.8);
  return normalize([out], 0.85);
}

export function shell(gen: Gen, kind: 'brass' | 'hull'): Channels {
  const out = seconds(gen, 0.7);
  const base = kind === 'brass' ? jitter(gen, 4300, 0.1) : jitter(gen, 1500, 0.1);
  const partials: (readonly [number, number, number])[] =
    kind === 'brass'
      ? [
          [base, 0.045, 1],
          [base * 1.62, 0.03, 0.55],
          [base * 2.31, 0.02, 0.35],
          [base * 0.71, 0.05, 0.4],
        ]
      : [
          [base, 0.012, 1],
          [base * 1.9, 0.008, 0.4],
        ];
  tinks(out, gen, 0, partials, kind === 'brass' ? 4 : 3, 0.5, kind === 'brass' ? 0.11 : 0.09);
  return normalize([out], 0.8);
}

export type MechPart =
  | 'button'
  | 'magout'
  | 'magin'
  | 'release'
  | 'rack'
  | 'charge'
  | 'shell'
  | 'pump'
  | 'bolt'
  | 'open'
  | 'close'
  | 'eject'
  | 'loader'
  | 'belt'
  | 'rocket'
  | 'dry'
  | 'switch'
  | 'pickup'
  | 'scope'
  | 'pin'
  | 'throw'
  | 'bounce'
  | 'swing'
  | 'punch'
  | 'aim'
  | 'bat'
  | 'stab'
  | 'breathin'
  | 'breathout'
  | 'armor'
  | 'ammo';

export function mechanism(gen: Gen, part: MechPart): Channels {
  const length: Record<MechPart, number> = {
    button: 0.12,
    magout: 0.32,
    magin: 0.3,
    release: 0.25,
    rack: 0.35,
    charge: 0.42,
    shell: 0.3,
    pump: 0.45,
    bolt: 0.7,
    open: 0.25,
    close: 0.25,
    eject: 0.7,
    loader: 0.3,
    belt: 0.6,
    rocket: 0.6,
    dry: 0.15,
    switch: 0.4,
    pickup: 0.5,
    scope: 0.35,
    pin: 0.35,
    throw: 0.5,
    bounce: 0.35,
    swing: 0.35,
    punch: 0.3,
    aim: 0.3,
    bat: 0.4,
    stab: 0.3,
    breathin: 0.7,
    breathout: 0.95,
    armor: 0.5,
    ammo: 0.6,
  };
  const out = seconds(gen, length[part]);
  switch (part) {
    case 'button':
      click(out, gen, 0.005, 0.15, 0.6);
      break;
    case 'magout':
      click(out, gen, 0.004, 0.3, 0.4);
      slide(out, gen, 0.02, 0.14, 0.35, 0.85);
      click(out, gen, 0.17, 0.4, 0.15);
      break;
    case 'magin':
      slide(out, gen, 0.004, 0.06, 0.25, 0.9);
      thud(out, gen, 0.07, jitter(gen, 260, 0.08), 0.012, 0.4);
      click(out, gen, 0.071, 0.62, 0.8);
      click(out, gen, 0.09, 0.4, 0.2);
      break;
    case 'release':
      click(out, gen, 0.004, 0.3, 0.25);
      click(out, gen, 0.02, 0.58, 0.95);
      mode(out, gen, 0.02, jitter(gen, 1350, 0.05), 0.05, 0.03);
      break;
    case 'rack':
      slide(out, gen, 0.004, 0.06, 0.35, 1.05);
      click(out, gen, 0.065, 0.48, 0.6);
      slide(out, gen, 0.1, 0.04, 0.3, 1.15);
      click(out, gen, 0.145, 0.55, 0.85);
      break;
    case 'charge':
      click(out, gen, 0.004, 0.35, 0.3);
      slide(out, gen, 0.01, 0.09, 0.4, 0.95);
      click(out, gen, 0.1, 0.5, 0.55);
      slide(out, gen, 0.2, 0.05, 0.25, 1.1);
      click(out, gen, 0.25, 0.62, 0.95);
      mode(out, gen, 0.25, jitter(gen, 880, 0.05), 0.06, 0.05);
      break;
    case 'shell':
      rustle(out, gen, 0, 0.08, 0.15, 1800);
      slide(out, gen, 0.05, 0.07, 0.3, 0.75);
      click(out, gen, 0.12, 0.45, 0.5);
      mode(out, gen, 0.12, jitter(gen, 1900, 0.05), 0.03, 0.04);
      break;
    case 'pump':
      slide(out, gen, 0.004, 0.07, 0.5, 0.8);
      click(out, gen, 0.075, 0.64, 0.75);
      thud(out, gen, 0.075, 210, 0.01, 0.25);
      slide(out, gen, 0.16, 0.06, 0.45, 0.9);
      click(out, gen, 0.225, 0.68, 0.95);
      thud(out, gen, 0.225, 230, 0.01, 0.3);
      break;
    case 'bolt':
      click(out, gen, 0.004, 0.42, 0.45);
      slide(out, gen, 0.04, 0.11, 0.4, 1.1);
      click(out, gen, 0.15, 0.55, 0.7);
      slide(out, gen, 0.25, 0.1, 0.38, 1.2);
      click(out, gen, 0.35, 0.6, 0.8);
      click(out, gen, 0.41, 0.45, 0.55);
      break;
    case 'open':
      click(out, gen, 0.004, 0.25, 0.45);
      slide(out, gen, 0.02, 0.05, 0.2, 1.2);
      click(out, gen, 0.07, 0.4, 0.6);
      break;
    case 'close':
      slide(out, gen, 0.004, 0.04, 0.2, 1.2);
      click(out, gen, 0.05, 0.55, 0.9);
      break;
    case 'eject':
      slide(out, gen, 0.004, 0.06, 0.25, 1.3);
      for (let index = 0; index < 5; index++)
        tinks(
          out,
          gen,
          0.1 + gen.rng() * 0.2,
          [
            [jitter(gen, 4300, 0.1), 0.035, 1],
            [jitter(gen, 6900, 0.1), 0.02, 0.5],
          ],
          3,
          0.18,
          0.08,
        );
      break;
    case 'loader':
      slide(out, gen, 0.004, 0.05, 0.25, 0.9);
      click(out, gen, 0.06, 0.5, 0.6);
      thud(out, gen, 0.06, 300, 0.01, 0.2);
      break;
    case 'belt':
      for (let index = 0; index < 9; index++) click(out, gen, 0.02 + index * 0.05 + gen.rng() * 0.02, 0.3, 0.18 + gen.rng() * 0.1);
      slide(out, gen, 0.01, 0.4, 0.15, 0.9);
      break;
    case 'rocket':
      slide(out, gen, 0.004, 0.3, 0.3, 0.6);
      thud(out, gen, 0.33, 150, 0.02, 0.7);
      click(out, gen, 0.335, 0.7, 0.7);
      break;
    case 'dry':
      click(out, gen, 0.004, 0.22, 0.9);
      mode(out, gen, 0.004, jitter(gen, 1950, 0.05), 0.02, 0.05);
      break;
    case 'switch':
      rustle(out, gen, 0, 0.2, 0.25, 1600);
      click(out, gen, 0.16, 0.45, 0.5);
      slide(out, gen, 0.18, 0.04, 0.12, 1);
      click(out, gen, 0.23, 0.35, 0.3);
      break;
    case 'pickup':
      rustle(out, gen, 0, 0.18, 0.25, 1500);
      click(out, gen, 0.12, 0.55, 0.6);
      thud(out, gen, 0.12, 190, 0.015, 0.3);
      click(out, gen, 0.25, 0.45, 0.4);
      break;
    case 'scope':
      click(out, gen, 0.004, 0.2, 0.25);
      whoosh(out, gen, 0.01, 0.25, 900, 3200, 0.08);
      break;
    case 'pin':
      slide(out, gen, 0.004, 0.06, 0.35, 1.3);
      click(out, gen, 0.07, 0.25, 0.5);
      mode(out, gen, 0.07, jitter(gen, 2700, 0.05), 0.07, 0.14);
      mode(out, gen, 0.07, jitter(gen, 4100, 0.05), 0.045, 0.08);
      break;
    case 'throw':
      whoosh(out, gen, 0, 0.32, 500, 2200, 0.45);
      click(out, gen, 0.1, 0.25, 0.25);
      mode(out, gen, 0.1, jitter(gen, 1700, 0.08), 0.12, 0.1);
      break;
    case 'bounce':
      thud(out, gen, 0.002, 160, 0.012, 0.6);
      click(out, gen, 0.002, 0.65, 0.45);
      modes(
        out,
        gen,
        0.002,
        [
          [jitter(gen, 780, 0.06), 0.035, 1],
          [jitter(gen, 1870, 0.06), 0.022, 0.6],
          [jitter(gen, 2950, 0.06), 0.015, 0.4],
        ],
        0.3,
      );
      break;
    case 'swing':
      whoosh(out, gen, 0, 0.28, between(gen, 400, 600), between(gen, 1600, 2200), 0.5);
      break;
    case 'punch': {
      thud(out, gen, 0.002, jitter(gen, 120, 0.1), 0.025, 0.8);
      const smack = burst(gen, 0.08, 0.0004, 0.01, 'pink');
      lowpass(smack, gen, 1800);
      mix(out, smack, gen, 0.002, 1.4);
      rustle(out, gen, 0, 0.12, 0.15, 1400);
      break;
    }
    case 'aim':
      rustle(out, gen, 0, 0.14, 0.3, 1700);
      slide(out, gen, 0.05, 0.03, 0.08, 1);
      click(out, gen, 0.09, 0.3, 0.2);
      break;
    case 'bat': {
      thud(out, gen, 0.002, jitter(gen, 115, 0.08), 0.03, 0.9);
      modes(
        out,
        gen,
        0.002,
        [
          [jitter(gen, 620, 0.06), 0.03, 1],
          [jitter(gen, 1150, 0.06), 0.02, 0.6],
          [jitter(gen, 1900, 0.06), 0.012, 0.4],
        ],
        0.45,
      );
      const smack = burst(gen, 0.1, 0.0003, 0.012, 'pink');
      lowpass(smack, gen, 2200);
      mix(out, smack, gen, 0.002, 1.2);
      break;
    }
    case 'stab': {
      whoosh(out, gen, 0, 0.08, 1800, 4200, 0.15);
      const cut = burst(gen, 0.06, 0.0005, 0.01);
      bandpass(cut, gen, 2600, 1.2);
      mix(out, cut, gen, 0.06, 0.8);
      thud(out, gen, 0.062, 140, 0.015, 0.35);
      break;
    }
    case 'breathin':
    case 'breathout': {
      const inhale = part === 'breathin';
      const duration = inhale ? 0.6 : 0.85;
      const air = pink(gen, duration);
      const body = air.slice();
      bandpass(air, gen, inhale ? 1500 : 950, 0.7);
      bandpass(body, gen, inhale ? 650 : 520, 2);
      mix(air, body, gen, 0, 0.8);
      lowpass(air, gen, inhale ? 4000 : 2600);
      shape(
        air,
        gen,
        inhale
          ? [
              [0, 0],
              [0.35, 1],
              [0.5, 0.9],
              [0.58, 0],
            ]
          : [
              [0, 0],
              [0.05, 1],
              [0.3, 0.7],
              [0.8, 0],
            ],
      );
      mix(out, air, gen, 0, 3);
      break;
    }
    case 'armor': {
      const rip = white(gen, 0.3);
      let level = 0;
      for (let index = 0; index < rip.length; index++) {
        if (gen.rng() < 9000 / gen.rate) level = 0.5 + gen.rng() * 0.5;
        level *= 0.97;
        rip[index] = (rip[index] ?? 0) * level;
      }
      bandpass(rip, gen, 3000, 0.8);
      shape(rip, gen, [
        [0, 0],
        [0.02, 1],
        [0.22, 0.7],
        [0.3, 0],
      ]);
      mix(out, rip, gen, 0.05, 1.2);
      rustle(out, gen, 0, 0.3, 0.3, 1200);
      thud(out, gen, 0.02, 150, 0.02, 0.3);
      break;
    }
    case 'ammo':
      thud(out, gen, 0, 180, 0.02, 0.4);
      for (let index = 0; index < 9; index++)
        tinks(
          out,
          gen,
          0.01 + gen.rng() * 0.25,
          [
            [jitter(gen, 4600, 0.12), 0.03, 1],
            [jitter(gen, 7300, 0.12), 0.018, 0.5],
          ],
          2,
          0.12,
          0.05,
        );
      break;
  }
  return normalize([fade(out, gen, 0, 0.02)], 0.85);
}
