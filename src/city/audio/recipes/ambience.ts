import {
  bandpass,
  between,
  brown,
  burst,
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
  pink,
  seconds,
  shape,
  sweep,
  white,
} from '../dsp';

export type Bed = 'traffic' | 'wind' | 'surf' | 'crickets' | 'room' | 'shop' | 'hall' | 'rain' | 'fire' | 'crowd' | 'rotor' | 'panic';
export type Space = 'open' | 'street' | 'canyon' | 'room' | 'hall';
export type Critter = 'tweet' | 'trill' | 'warble' | 'coo' | 'gull';

function wobble(gen: Gen, length: number, perSecond: number, min: number, max: number): Float32Array {
  const out = new Float32Array(length);
  const step = Math.max(1, Math.round(gen.rate / perSecond));
  let from = between(gen, min, max);
  let to = between(gen, min, max);
  for (let index = 0; index < length; index++) {
    const local = index % step;
    if (local === 0 && index > 0) {
      from = to;
      to = between(gen, min, max);
    }
    const t = local / step;
    out[index] = from + (to - from) * (0.5 - 0.5 * Math.cos(Math.PI * t));
  }
  return out;
}

function modulate(data: Float32Array, envelope: Float32Array): Float32Array {
  for (let index = 0; index < data.length; index++) data[index] = (data[index] ?? 0) * (envelope[index] ?? 1);
  return data;
}

function swell(gen: Gen, target: Float32Array, at: number, duration: number, source: Float32Array, gain: number): void {
  const start = Math.round(at * gen.rate);
  const length = Math.min(source.length, Math.round(duration * gen.rate));
  for (let index = 0; index < length; index++) {
    const t = index / length;
    const envelope = Math.exp(-(((t - 0.5) / 0.2) ** 2));
    const at2 = (start + index) % target.length;
    target[at2] = (target[at2] ?? 0) + (source[index] ?? 0) * envelope * gain;
  }
}

export function bed(gen: Gen, kind: Bed): Channels {
  const lengths: Record<Bed, number> = {
    traffic: 14,
    wind: 12,
    surf: 14,
    crickets: 10,
    room: 8,
    shop: 8,
    hall: 10,
    rain: 10,
    fire: 7,
    crowd: 10,
    rotor: 6,
    panic: 9,
  };
  const length = lengths[kind];
  const overlap = 1.5;
  const total = length + overlap;
  const stereo = kind !== 'room' && kind !== 'shop' && kind !== 'fire' && kind !== 'rotor';
  const channels = stereo ? [seconds(gen, total), seconds(gen, total)] : [seconds(gen, total)];
  switch (kind) {
    case 'traffic': {
      for (const out of channels) {
        const rumble = brown(gen, total);
        lowpass(rumble, gen, 220);
        mix(out, rumble, gen, 0, 0.8);
        const hush = pink(gen, total);
        bandpass(hush, gen, 700, 0.5);
        modulate(hush, wobble(gen, hush.length, 0.4, 0.4, 1));
        mix(out, hush, gen, 0, 1.2);
      }
      for (let index = 0; index < 11; index++) {
        const duration = between(gen, 3, 6);
        const pass = pink(gen, duration);
        const center = between(gen, 380, 900);
        sweep(pass, gen, 'bandpass', center * 1.18, center * 0.82, duration, 0.8);
        const tire = white(gen, duration, 0.25);
        bandpass(tire, gen, 2200, 0.6);
        mix(pass, tire, gen, 0, 1);
        const pan = gen.rng();
        const at = gen.rng() * total;
        const gain = between(gen, 0.6, 1.6);
        swell(gen, channels[0] ?? new Float32Array(1), at, duration, pass, gain * (1 - pan * 0.8));
        swell(gen, channels[1] ?? new Float32Array(1), at + 0.01, duration, pass, gain * (0.2 + pan * 0.8));
      }
      break;
    }
    case 'wind': {
      const gusts = wobble(gen, Math.round(total * gen.rate), 0.35, 0.25, 1);
      for (const out of channels) {
        const air = pink(gen, total);
        lowpass(air, gen, 650);
        highpass(air, gen, 60);
        modulate(air, gusts);
        mix(out, air, gen, 0, 1.4);
        const whistle = white(gen, total);
        bandpass(whistle, gen, jitter(gen, 1100, 0.1), 12);
        for (let index = 0; index < whistle.length; index++) whistle[index] = (whistle[index] ?? 0) * (gusts[index] ?? 0) ** 3;
        mix(out, whistle, gen, 0, 0.5);
      }
      break;
    }
    case 'surf': {
      for (const out of channels) {
        const under = brown(gen, total);
        lowpass(under, gen, 200);
        mix(out, under, gen, 0, 0.6);
      }
      let time = between(gen, 0, 2);
      while (time < total) {
        const rise = between(gen, 1, 1.6);
        const fall = between(gen, 3, 4.5);
        const wave = pink(gen, rise + fall);
        sweep(wave, gen, 'lowpass', 400, 3200, rise, 0.7);
        shape(wave, gen, [
          [0, 0],
          [rise * 0.85, 0.6],
          [rise, 1],
          [rise + fall * 0.3, 0.45],
          [rise + fall, 0],
        ]);
        const fizz = seconds(gen, rise + fall);
        grains(fizz, gen, rise, fall * 0.9, 1800, 0.3, 0.0004, 2.5);
        highpass(fizz, gen, 2500);
        mix(wave, fizz, gen, 0, 0.6);
        const pan = gen.rng();
        swell(gen, channels[0] ?? new Float32Array(1), time, rise + fall, wave, 1.6 * (1 - pan * 0.6));
        swell(gen, channels[1] ?? new Float32Array(1), time + 0.02, rise + fall, wave, 1.6 * (0.4 + pan * 0.6));
        time += between(gen, 5, 7.5);
      }
      for (const out of channels) {
        const hiss = white(gen, total, 0.06);
        highpass(hiss, gen, 3000);
        mix(out, hiss, gen, 0, 1);
      }
      break;
    }
    case 'crickets': {
      for (let cricket = 0; cricket < 7; cricket++) {
        const carrier = between(gen, 3900, 5300);
        const pan = gen.rng();
        const level = between(gen, 0.2, 1);
        const pulses = Math.round(between(gen, 2, 4));
        const every = between(gen, 0.35, 0.8);
        const voice = seconds(gen, total);
        let time = gen.rng() * every;
        while (time < total) {
          for (let pulse = 0; pulse < pulses; pulse++) {
            const start = Math.round((time + pulse * 0.032) * gen.rate);
            const span = Math.round(between(gen, 0.012, 0.018) * gen.rate);
            for (let index = 0; index < span && start + index < voice.length; index++) {
              const t = (start + index) / gen.rate;
              voice[start + index] = (voice[start + index] ?? 0) + Math.sin(Math.PI * 2 * carrier * t) * Math.sin((Math.PI * index) / span);
            }
          }
          time += every * jitter(gen, 1, 0.1);
        }
        mix(channels[0] ?? voice, voice, gen, 0, level * (1 - pan * 0.8));
        mix(channels[1] ?? voice, voice, gen, 0, level * (0.2 + pan * 0.8));
      }
      for (const out of channels) {
        const hiss = white(gen, total, 0.05);
        bandpass(hiss, gen, 6200, 2);
        mix(out, hiss, gen, 0, 1);
      }
      break;
    }
    case 'room':
    case 'shop':
    case 'hall': {
      for (const out of channels) {
        const air = brown(gen, total);
        lowpass(air, gen, kind === 'hall' ? 260 : 180);
        mix(out, air, gen, 0, 0.9);
        const vent = pink(gen, total);
        bandpass(vent, gen, kind === 'hall' ? 700 : 500, 0.7);
        mix(out, vent, gen, 0, kind === 'hall' ? 0.6 : 0.35);
        const hum = seconds(gen, total);
        for (let index = 0; index < hum.length; index++) {
          const t = index / gen.rate;
          hum[index] = Math.sin(Math.PI * 2 * 60 * t) * 0.5 + Math.sin(Math.PI * 2 * 120 * t) * 0.3 + Math.sin(Math.PI * 2 * 180 * t) * 0.1;
        }
        mix(out, hum, gen, 0, 0.04);
        if (kind === 'shop') {
          const buzz = seconds(gen, total);
          for (let index = 0; index < buzz.length; index++) {
            const t = index / gen.rate;
            const wave = Math.sin(Math.PI * 2 * 120 * t);
            buzz[index] = Math.sign(wave) * Math.abs(wave) ** 0.3;
          }
          bandpass(buzz, gen, 1800, 0.8);
          mix(out, buzz, gen, 0, 0.03);
          const fridge = seconds(gen, total);
          for (let index = 0; index < fridge.length; index++) {
            const t = index / gen.rate;
            fridge[index] =
              (Math.sin(Math.PI * 2 * 50 * t) + 0.5 * Math.sin(Math.PI * 2 * 100 * t)) * (0.7 + 0.3 * Math.sin(Math.PI * 2 * 0.15 * t));
          }
          mix(out, fridge, gen, 0, 0.12);
        }
      }
      break;
    }
    case 'rain': {
      for (const out of channels) {
        const hiss = pink(gen, total);
        highpass(hiss, gen, 900);
        mix(out, hiss, gen, 0, 1);
        grains(out, gen, 0, total, 900, 0.35, 0.0006);
        const drops = seconds(gen, total);
        grains(drops, gen, 0, total, 60, 0.5, 0.003);
        bandpass(drops, gen, 2600, 1.5);
        mix(out, drops, gen, 0, 1);
      }
      break;
    }
    case 'fire': {
      const out = channels[0] ?? seconds(gen, total);
      const roar = brown(gen, total);
      lowpass(roar, gen, 380);
      modulate(roar, wobble(gen, roar.length, 3, 0.5, 1));
      mix(out, roar, gen, 0, 1.2);
      const crackle = seconds(gen, total);
      grains(crackle, gen, 0, total, 40, 0.9, 0.0012);
      highpass(crackle, gen, 1200);
      mix(out, crackle, gen, 0, 0.8);
      const hiss = pink(gen, total);
      bandpass(hiss, gen, 3000, 0.6);
      modulate(hiss, wobble(gen, hiss.length, 2, 0.2, 0.6));
      mix(out, hiss, gen, 0, 0.5);
      break;
    }
    case 'crowd': {
      for (let voice = 0; voice < 10; voice++) {
        const talk = pink(gen, total);
        const first = between(gen, 420, 780);
        const second = between(gen, 1100, 1900);
        const formant = talk.slice();
        bandpass(talk, gen, first, 4);
        bandpass(formant, gen, second, 5);
        mix(talk, formant, gen, 0, 0.6);
        const syllables = wobble(gen, talk.length, between(gen, 4, 6), 0, 1);
        const phrases = wobble(gen, talk.length, 0.5, -0.6, 1);
        for (let index = 0; index < talk.length; index++)
          talk[index] = (talk[index] ?? 0) * (syllables[index] ?? 0) ** 2 * Math.max(0, phrases[index] ?? 0);
        const pan = gen.rng();
        mix(channels[0] ?? talk, talk, gen, 0, 1 - pan * 0.7);
        mix(channels[1] ?? talk, talk, gen, 0, 0.3 + pan * 0.7);
      }
      for (const out of channels) lowpass(out, gen, 3200);
      break;
    }
    case 'rotor': {
      const out = channels[0] ?? seconds(gen, total);
      const rate = gen.rate;
      const period = length / Math.round(length * 18);
      const tailPeriod = length / Math.round(length * 96);
      const thump = pink(gen, total);
      bandpass(thump, gen, 280, 0.6);
      const air = brown(gen, total);
      lowpass(air, gen, 140);
      const buzz = white(gen, total);
      bandpass(buzz, gen, 1300, 1.4);
      for (let index = 0; index < out.length; index++) {
        const t = index / rate;
        const phase = (t % period) / period;
        const slap = Math.exp(-phase * 6.5) * (1 - Math.exp(-phase * 90));
        const tail = 0.55 + 0.45 * Math.cos((2 * Math.PI * (t % tailPeriod)) / tailPeriod);
        const low = Math.sin(2 * Math.PI * 36 * t) * slap;
        const whine = Math.sin(2 * Math.PI * 2240 * t + 0.8 * Math.sin(2 * Math.PI * 2 * t));
        out[index] =
          (thump[index] ?? 0) * (0.06 + 2.6 * slap ** 1.5) +
          low * 0.12 +
          (air[index] ?? 0) * 0.25 +
          (buzz[index] ?? 0) * 0.07 * tail +
          whine * 0.006;
      }
      break;
    }
    case 'panic': {
      for (let voice = 0; voice < 12; voice++) {
        const talk = pink(gen, total);
        const formant = talk.slice();
        bandpass(talk, gen, between(gen, 600, 1050), 4);
        bandpass(formant, gen, between(gen, 1500, 2600), 5);
        mix(talk, formant, gen, 0, 0.7);
        const syllables = wobble(gen, talk.length, between(gen, 6, 9), 0, 1);
        const phrases = wobble(gen, talk.length, 0.9, -0.3, 1);
        for (let index = 0; index < talk.length; index++)
          talk[index] = (talk[index] ?? 0) * (syllables[index] ?? 0) ** 2 * Math.max(0, phrases[index] ?? 0);
        const pan = gen.rng();
        mix(channels[0] ?? talk, talk, gen, 0, 1 - pan * 0.7);
        mix(channels[1] ?? talk, talk, gen, 0, 0.3 + pan * 0.7);
      }
      for (let shout = 0; shout < 9; shout++) {
        const duration = between(gen, 0.45, 1.1);
        const cry = seconds(gen, duration);
        const rate = gen.rate;
        const start = between(gen, 380, 620);
        const end = start * between(gen, 0.62, 0.85);
        let phase = 0;
        for (let index = 0; index < cry.length; index++) {
          const t = index / cry.length;
          const pitch = (start + (end - start) * t) * (1 + 0.025 * Math.sin(index * 0.0021 * (6 + shout)));
          phase += pitch / rate;
          let wave = 0;
          for (let harmonic = 1; harmonic <= 7; harmonic++) wave += Math.sin(2 * Math.PI * phase * harmonic) / harmonic;
          const envelope = Math.min(1, t * 22) * (1 - t) ** 1.4;
          cry[index] = wave * envelope;
        }
        const bright = cry.slice();
        bandpass(cry, gen, between(gen, 850, 1100), 2.2);
        bandpass(bright, gen, between(gen, 2300, 2900), 3);
        mix(cry, bright, gen, 0, 0.6);
        const breath = white(gen, duration, 0.12);
        bandpass(breath, gen, 1800, 0.8);
        mix(cry, breath, gen, 0, 1);
        const at = gen.rng() * (total - duration);
        const pan = gen.rng();
        const gain = between(gen, 0.16, 0.36);
        mix(channels[0] ?? cry, cry, gen, at, gain * (1 - pan * 0.7));
        mix(channels[1] ?? cry, cry, gen, at, gain * (0.3 + pan * 0.7));
      }
      for (const out of channels) lowpass(out, gen, 4200);
      break;
    }
  }
  const looped = loopify(channels, gen, overlap);
  const levels: Record<Bed, number> = {
    traffic: 0.14,
    wind: 0.12,
    surf: 0.16,
    crickets: 0.06,
    room: 0.08,
    shop: 0.08,
    hall: 0.08,
    rain: 0.14,
    fire: 0.16,
    crowd: 0.1,
    rotor: 0.2,
    panic: 0.12,
  };
  return normalizeRms(looped, levels[kind]);
}

export function critter(gen: Gen, kind: Critter): Channels {
  const out = seconds(gen, kind === 'gull' ? 2.2 : 1.4);
  switch (kind) {
    case 'tweet': {
      const notes = Math.round(between(gen, 3, 6));
      let time = 0.01;
      const base = between(gen, 2600, 4200);
      for (let note = 0; note < notes; note++) {
        const duration = between(gen, 0.04, 0.09);
        const up = gen.rng() < 0.5;
        glide(out, gen, time, duration, base * (up ? 0.85 : 1.2), base * (up ? 1.2 : 0.85), between(gen, 0.5, 1), [1, 0.12, 0.04], 1);
        time += duration + between(gen, 0.04, 0.12);
      }
      break;
    }
    case 'trill': {
      const duration = between(gen, 0.35, 0.6);
      const tone = seconds(gen, duration);
      glide(tone, gen, 0, duration, between(gen, 3400, 3900), between(gen, 2700, 3100), 1, [1, 0.1], 1);
      const rate = between(gen, 22, 30);
      for (let index = 0; index < tone.length; index++)
        tone[index] = (tone[index] ?? 0) * Math.max(0, Math.sin((Math.PI * 2 * rate * index) / gen.rate));
      mix(out, tone, gen, 0.01, 1);
      break;
    }
    case 'warble': {
      const duration = between(gen, 0.5, 0.8);
      const carrier = between(gen, 2700, 3400);
      const speed = between(gen, 11, 16);
      const length = Math.round(duration * gen.rate);
      const start = Math.round(0.01 * gen.rate);
      let phase = 0;
      for (let index = 0; index < length; index++) {
        const t = index / gen.rate;
        phase += (Math.PI * 2 * (carrier + 420 * Math.sin(Math.PI * 2 * speed * t))) / gen.rate;
        const envelope = Math.sin((Math.PI * index) / length) ** 0.6;
        out[start + index] = (out[start + index] ?? 0) + Math.sin(phase) * envelope;
      }
      break;
    }
    case 'coo': {
      let time = 0.02;
      const notes = Math.round(between(gen, 2, 3));
      for (let note = 0; note < notes; note++) {
        const duration = between(gen, 0.25, 0.4);
        const tone = seconds(gen, duration);
        const from = between(gen, 480, 560);
        glide(tone, gen, 0, duration, from, from * between(gen, 0.78, 0.86), 1, [1, 0.35, 0.12], 1);
        for (let index = 0; index < tone.length; index++) {
          const t = index / tone.length;
          tone[index] = (tone[index] ?? 0) * Math.sin(Math.PI * t) ** 1.5 * (1 + 0.15 * Math.sin((Math.PI * 2 * 6 * index) / gen.rate));
        }
        const breath = burst(gen, duration, duration * 0.3, duration * 0.4, 'pink');
        lowpass(breath, gen, 900);
        mix(tone, breath, gen, 0, 0.25);
        mix(out, tone, gen, time, note === 1 ? 1 : 0.8);
        time += duration + between(gen, 0.08, 0.2);
      }
      break;
    }
    case 'gull': {
      let time = 0.01;
      const calls = Math.round(between(gen, 2, 4));
      for (let call = 0; call < calls; call++) {
        const duration = between(gen, 0.28, 0.45);
        const length = Math.round(duration * gen.rate);
        const start = Math.round(time * gen.rate);
        const top = between(gen, 1800, 2200);
        let phase = 0;
        let rough = 1;
        for (let index = 0; index < length && start + index < out.length; index++) {
          const t = index / length;
          const frequency = t < 0.3 ? 1300 + (top - 1300) * (t / 0.3) : top - (top - 1100) * ((t - 0.3) / 0.7) ** 0.8;
          phase += (Math.PI * 2 * frequency) / gen.rate;
          if (gen.rng() < 0.01) rough = 0.6 + gen.rng() * 0.4;
          let value = 0;
          const harmonics = [1, 0.7, 0.5, 0.35, 0.2, 0.1];
          for (let harmonic = 0; harmonic < harmonics.length; harmonic++)
            value += Math.sin(phase * (harmonic + 1)) * (harmonics[harmonic] ?? 0);
          out[start + index] = (out[start + index] ?? 0) + value * rough * Math.sin(Math.PI * t) ** 0.7;
        }
        time += duration + between(gen, 0.08, 0.2);
      }
      bandpass(out, gen, 2400, 0.6);
      break;
    }
  }
  return normalize([fade(out, gen, 0, 0.05)], 0.7);
}

export function plane(gen: Gen): Channels {
  const length = 22;
  const channels = [seconds(gen, length), seconds(gen, length)];
  for (const [side, out] of channels.entries()) {
    const rumble = brown(gen, length);
    lowpass(rumble, gen, 300);
    mix(out, rumble, gen, 0, 1);
    const jet = pink(gen, length);
    sweep(jet, gen, 'bandpass', 1700, 900, length, 1.2);
    mix(out, jet, gen, 0, 0.7);
    glide(out, gen, 0, length, 2350, 2050, 0.01, [1, 0.3], 1);
    shape(out, gen, [
      [0, 0],
      [9 + side * 0.5, 0.7],
      [11, 1],
      [14 + side * 0.5, 0.6],
      [length, 0],
    ]);
  }
  return normalize(channels, 0.7);
}

interface SpaceProfile {
  length: number;
  predelay: number;
  decay: readonly [number, number, number];
  early: readonly (readonly [number, number])[];
  density: number;
}

const SPACES: Record<Space, SpaceProfile> = {
  open: {
    length: 1.3,
    predelay: 0.02,
    decay: [1.1, 0.8, 0.4],
    early: [
      [0.035, 0.35],
      [0.09, 0.25],
      [0.16, 0.15],
    ],
    density: 600,
  },
  street: {
    length: 1.9,
    predelay: 0.012,
    decay: [1.7, 1.3, 0.6],
    early: [
      [0.021, 0.5],
      [0.047, 0.42],
      [0.069, 0.3],
      [0.094, 0.26],
      [0.13, 0.18],
    ],
    density: 1800,
  },
  canyon: {
    length: 2.7,
    predelay: 0.01,
    decay: [2.5, 2, 0.9],
    early: [
      [0.018, 0.55],
      [0.036, 0.45],
      [0.055, 0.4],
      [0.073, 0.35],
      [0.11, 0.3],
      [0.15, 0.22],
    ],
    density: 3000,
  },
  room: {
    length: 0.8,
    predelay: 0.003,
    decay: [0.6, 0.5, 0.3],
    early: [
      [0.005, 0.5],
      [0.009, 0.4],
      [0.013, 0.35],
      [0.019, 0.3],
    ],
    density: 0,
  },
  hall: {
    length: 2.3,
    predelay: 0.012,
    decay: [2, 1.7, 0.9],
    early: [
      [0.011, 0.45],
      [0.019, 0.4],
      [0.028, 0.35],
      [0.041, 0.3],
    ],
    density: 0,
  },
};

export function impulse(gen: Gen, space: Space): Channels {
  const profile = SPACES[space];
  const channels: Channels = [];
  for (let side = 0; side < 2; side++) {
    const length = Math.round(profile.length * gen.rate);
    const noise = new Float32Array(length);
    if (profile.density > 0) {
      const chance = profile.density / gen.rate;
      for (let index = 0; index < length; index++) if (gen.rng() < chance) noise[index] = gen.rng() < 0.5 ? -1 : 1;
      lowpass(noise, gen, 7000);
    } else for (let index = 0; index < length; index++) noise[index] = gen.rng() * 2 - 1;
    const low = lowpass(noise.slice(), gen, 350);
    const high = highpass(noise.slice(), gen, 3500);
    const out = new Float32Array(length);
    const start = Math.round(profile.predelay * gen.rate);
    for (let index = start; index < length; index++) {
      const t = (index - start) / gen.rate;
      const lowPart = low[index] ?? 0;
      const highPart = high[index] ?? 0;
      const midPart = (noise[index] ?? 0) - lowPart - highPart;
      out[index] =
        lowPart * Math.exp((-6.91 * t) / profile.decay[0]) +
        midPart * Math.exp((-6.91 * t) / profile.decay[1]) +
        highPart * Math.exp((-6.91 * t) / profile.decay[2]);
    }
    const ramp = Math.round(0.004 * gen.rate);
    for (let index = 0; index < ramp; index++) out[start + index] = (out[start + index] ?? 0) * (index / ramp);
    for (const [time, gain] of profile.early) {
      const tap = burst(gen, 0.006, 0.0001, 0.0008);
      lowpass(tap, gen, 6000 / (1 + time * 20));
      mix(out, tap, gen, time * jitter(gen, 1, 0.12) + side * 0.0013, gain * 4 * jitter(gen, 1, 0.2));
    }
    fade(out, gen, 0, profile.length * 0.3);
    channels.push(out);
  }
  let energy = 0;
  for (const data of channels) for (let index = 0; index < data.length; index++) energy += (data[index] ?? 0) ** 2;
  const gain = 1 / Math.sqrt(Math.max(1e-9, energy / 2));
  for (const data of channels) for (let index = 0; index < data.length; index++) data[index] = (data[index] ?? 0) * gain;
  return channels;
}
