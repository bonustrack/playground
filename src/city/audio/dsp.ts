export type Channels = Float32Array[];

export interface Gen {
  rate: number;
  rng: () => number;
  variant: number;
}

export type FilterType = 'lowpass' | 'highpass' | 'bandpass' | 'notch' | 'peak' | 'lowshelf' | 'highshelf';

const TAU = Math.PI * 2;
const coefficients = new Float64Array(5);

export function createRng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashName(name: string): number {
  let hash = 2166136261;
  for (let index = 0; index < name.length; index++) {
    hash ^= name.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function between(gen: Gen, min: number, max: number): number {
  return min + (max - min) * gen.rng();
}

export function jitter(gen: Gen, value: number, amount: number): number {
  return value * (1 + (gen.rng() * 2 - 1) * amount);
}

export function seconds(gen: Gen, duration: number): Float32Array {
  return new Float32Array(Math.max(1, Math.round(duration * gen.rate)));
}

function design(type: FilterType, frequency: number, q: number, gain: number, rate: number): void {
  const f = Math.min(rate * 0.49, Math.max(5, frequency));
  const w = (TAU * f) / rate;
  const cos = Math.cos(w);
  const sin = Math.sin(w);
  const alpha = sin / (2 * Math.max(0.05, q));
  const a = 10 ** (gain / 40);
  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;
  if (type === 'lowpass') {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = b0;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === 'highpass') {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = b0;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === 'bandpass') {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === 'notch') {
    b0 = 1;
    b1 = -2 * cos;
    b2 = 1;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === 'peak') {
    b0 = 1 + alpha * a;
    b1 = -2 * cos;
    b2 = 1 - alpha * a;
    a0 = 1 + alpha / a;
    a1 = -2 * cos;
    a2 = 1 - alpha / a;
  } else {
    const shelf = (sin / 2) * Math.SQRT2 * 2 * Math.sqrt(a);
    if (type === 'lowshelf') {
      b0 = a * (a + 1 - (a - 1) * cos + shelf);
      b1 = 2 * a * (a - 1 - (a + 1) * cos);
      b2 = a * (a + 1 - (a - 1) * cos - shelf);
      a0 = a + 1 + (a - 1) * cos + shelf;
      a1 = -2 * (a - 1 + (a + 1) * cos);
      a2 = a + 1 + (a - 1) * cos - shelf;
    } else {
      b0 = a * (a + 1 + (a - 1) * cos + shelf);
      b1 = -2 * a * (a - 1 + (a + 1) * cos);
      b2 = a * (a + 1 + (a - 1) * cos - shelf);
      a0 = a + 1 - (a - 1) * cos + shelf;
      a1 = 2 * (a - 1 - (a + 1) * cos);
      a2 = a + 1 - (a - 1) * cos - shelf;
    }
  }
  coefficients[0] = b0 / a0;
  coefficients[1] = b1 / a0;
  coefficients[2] = b2 / a0;
  coefficients[3] = a1 / a0;
  coefficients[4] = a2 / a0;
}

export function filter(data: Float32Array, gen: Gen, type: FilterType, frequency: number, q = 0.707, gain = 0): Float32Array {
  design(type, frequency, q, gain, gen.rate);
  const b0 = coefficients[0] ?? 1;
  const b1 = coefficients[1] ?? 0;
  const b2 = coefficients[2] ?? 0;
  const a1 = coefficients[3] ?? 0;
  const a2 = coefficients[4] ?? 0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let index = 0; index < data.length; index++) {
    const x = data[index] ?? 0;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    data[index] = y;
  }
  return data;
}

export function lowpass(data: Float32Array, gen: Gen, frequency: number, q = 0.707): Float32Array {
  return filter(data, gen, 'lowpass', frequency, q);
}

export function highpass(data: Float32Array, gen: Gen, frequency: number, q = 0.707): Float32Array {
  return filter(data, gen, 'highpass', frequency, q);
}

export function bandpass(data: Float32Array, gen: Gen, frequency: number, q = 1): Float32Array {
  return filter(data, gen, 'bandpass', frequency, q);
}

export function peak(data: Float32Array, gen: Gen, frequency: number, q: number, gain: number): Float32Array {
  return filter(data, gen, 'peak', frequency, q, gain);
}

export function sweep(
  data: Float32Array,
  gen: Gen,
  type: FilterType,
  from: number,
  to: number,
  duration: number,
  q = 0.707,
  start = 0,
): Float32Array {
  const block = 32;
  const begin = Math.round(start * gen.rate);
  const span = Math.max(1, duration * gen.rate);
  const ratio = to / from;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a1 = 0;
  let a2 = 0;
  for (let index = 0; index < data.length; index++) {
    if (index % block === 0) {
      const progress = Math.min(1, Math.max(0, (index - begin) / span));
      design(type, from * ratio ** progress, q, 0, gen.rate);
      b0 = coefficients[0] ?? 1;
      b1 = coefficients[1] ?? 0;
      b2 = coefficients[2] ?? 0;
      a1 = coefficients[3] ?? 0;
      a2 = coefficients[4] ?? 0;
    }
    const x = data[index] ?? 0;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    data[index] = y;
  }
  return data;
}

export function white(gen: Gen, duration: number, amplitude = 1): Float32Array {
  const data = seconds(gen, duration);
  for (let index = 0; index < data.length; index++) data[index] = (gen.rng() * 2 - 1) * amplitude;
  return data;
}

export function pink(gen: Gen, duration: number, amplitude = 1): Float32Array {
  const data = seconds(gen, duration);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let index = 0; index < data.length; index++) {
    const w = gen.rng() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    data[index] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11 * amplitude;
    b6 = w * 0.115926;
  }
  return data;
}

export function brown(gen: Gen, duration: number, amplitude = 1): Float32Array {
  const data = seconds(gen, duration);
  let last = 0;
  for (let index = 0; index < data.length; index++) {
    last = (last + 0.02 * (gen.rng() * 2 - 1)) / 1.02;
    data[index] = last * 3.5 * amplitude;
  }
  return data;
}

export function decay(data: Float32Array, gen: Gen, attack: number, tau: number, start = 0, hold = 0): Float32Array {
  const begin = Math.round(start * gen.rate);
  const rise = Math.max(1, attack * gen.rate);
  const keep = hold * gen.rate;
  const fall = Math.exp(-1 / Math.max(1, tau * gen.rate));
  let level = 1;
  for (let index = 0; index < data.length; index++) {
    const local = index - begin;
    if (local < 0) {
      data[index] = 0;
      continue;
    }
    let gain: number;
    if (local < rise) gain = local / rise;
    else if (local < rise + keep) gain = 1;
    else {
      level *= fall;
      gain = level;
    }
    data[index] = (data[index] ?? 0) * gain;
  }
  return data;
}

export function shape(data: Float32Array, gen: Gen, points: readonly (readonly [number, number])[]): Float32Array {
  let segment = 0;
  for (let index = 0; index < data.length; index++) {
    const time = index / gen.rate;
    while (segment < points.length - 2 && time > (points[segment + 1]?.[0] ?? Infinity)) segment++;
    const from = points[segment] ?? [0, 0];
    const to = points[segment + 1] ?? from;
    const span = to[0] - from[0];
    const t = span > 0 ? Math.min(1, Math.max(0, (time - from[0]) / span)) : 1;
    const gain = time <= from[0] ? from[1] : time >= to[0] ? to[1] : from[1] + (to[1] - from[1]) * t;
    data[index] = (data[index] ?? 0) * gain;
  }
  return data;
}

export function mix(target: Float32Array, source: Float32Array, gen: Gen, at = 0, gain = 1): Float32Array {
  const offset = Math.round(at * gen.rate);
  const end = Math.min(target.length, offset + source.length);
  for (let index = Math.max(0, offset); index < end; index++) target[index] = (target[index] ?? 0) + (source[index - offset] ?? 0) * gain;
  return target;
}

export function mode(
  target: Float32Array,
  gen: Gen,
  at: number,
  frequency: number,
  tau: number,
  amplitude: number,
  attack = 0.0004,
): Float32Array {
  const start = Math.round(at * gen.rate);
  const length = Math.min(target.length - start, Math.ceil(tau * 7 * gen.rate));
  const step = (TAU * frequency) / gen.rate;
  const fall = Math.exp(-1 / Math.max(1, tau * gen.rate));
  const rise = Math.max(1, attack * gen.rate);
  let level = amplitude;
  let phase = gen.rng() * TAU;
  for (let index = 0; index < length; index++) {
    const gain = index < rise ? index / rise : 1;
    target[start + index] = (target[start + index] ?? 0) + Math.sin(phase) * level * gain;
    phase += step;
    level *= fall;
  }
  return target;
}

export function modes(
  target: Float32Array,
  gen: Gen,
  at: number,
  partials: readonly (readonly [number, number, number])[],
  amplitude: number,
  spread = 0,
): Float32Array {
  for (const [frequency, tau, gain] of partials)
    mode(target, gen, at, jitter(gen, frequency, spread), jitter(gen, tau, spread), amplitude * gain);
  return target;
}

export function glide(
  target: Float32Array,
  gen: Gen,
  at: number,
  duration: number,
  from: number,
  to: number,
  amplitude: number,
  harmonics: readonly number[] = [1],
  curve = 1,
): Float32Array {
  const start = Math.round(at * gen.rate);
  const length = Math.min(target.length - start, Math.round(duration * gen.rate));
  const ratio = to / from;
  let phase = gen.rng() * TAU;
  for (let index = 0; index < length; index++) {
    const t = index / Math.max(1, length);
    const frequency = from * ratio ** (t ** curve);
    phase += (TAU * frequency) / gen.rate;
    let value = 0;
    for (let harmonic = 0; harmonic < harmonics.length; harmonic++) value += Math.sin(phase * (harmonic + 1)) * (harmonics[harmonic] ?? 0);
    const envelope = Math.min(1, index / (gen.rate * 0.004)) * Math.min(1, (length - index) / (gen.rate * 0.01));
    target[start + index] = (target[start + index] ?? 0) + value * amplitude * envelope;
  }
  return target;
}

export function burst(gen: Gen, duration: number, attack: number, tau: number, color: 'white' | 'pink' | 'brown' = 'white'): Float32Array {
  const data = color === 'pink' ? pink(gen, duration) : color === 'brown' ? brown(gen, duration) : white(gen, duration);
  return decay(data, gen, attack, tau);
}

export function grains(
  target: Float32Array,
  gen: Gen,
  at: number,
  duration: number,
  perSecond: number,
  amplitude: number,
  grainTau: number,
  falloff = 0,
): Float32Array {
  const start = Math.round(at * gen.rate);
  const length = Math.min(target.length - start, Math.round(duration * gen.rate));
  const chance = perSecond / gen.rate;
  const fall = Math.exp(-1 / Math.max(1, grainTau * gen.rate));
  let level = 0;
  let sign = 1;
  for (let index = 0; index < length; index++) {
    const progress = index / Math.max(1, length);
    const density = falloff > 0 ? Math.exp(-progress * falloff) : 1;
    if (gen.rng() < chance * density) {
      level = amplitude * (0.25 + 0.75 * gen.rng()) * (falloff > 0 ? density : 1);
      sign = gen.rng() < 0.5 ? -1 : 1;
    }
    target[start + index] = (target[start + index] ?? 0) + level * sign * (gen.rng() * 2 - 1);
    level *= fall;
  }
  return target;
}

export function saturate(data: Float32Array, drive: number): Float32Array {
  const norm = 1 / Math.tanh(drive);
  for (let index = 0; index < data.length; index++) data[index] = Math.tanh((data[index] ?? 0) * drive) * norm;
  return data;
}

export function punch(data: Float32Array, gen: Gen, drive: number, tau: number): Float32Array {
  const fall = Math.exp(-1 / Math.max(1, tau * gen.rate));
  let extra = Math.max(0, drive - 1);
  for (let index = 0; index < data.length; index++) {
    data[index] = Math.tanh((data[index] ?? 0) * (1 + extra));
    extra *= fall;
  }
  return data;
}

export function scale(data: Float32Array, gain: number): Float32Array {
  for (let index = 0; index < data.length; index++) data[index] = (data[index] ?? 0) * gain;
  return data;
}

export function peakOf(channels: Channels): number {
  let best = 0;
  for (const data of channels) for (let index = 0; index < data.length; index++) best = Math.max(best, Math.abs(data[index] ?? 0));
  return best;
}

export function rmsOf(channels: Channels): number {
  let sum = 0;
  let count = 0;
  for (const data of channels) {
    for (let index = 0; index < data.length; index++) sum += (data[index] ?? 0) ** 2;
    count += data.length;
  }
  return Math.sqrt(sum / Math.max(1, count));
}

export function normalize(channels: Channels, target = 0.89): Channels {
  const top = peakOf(channels);
  if (top < 1e-9) return channels;
  for (const data of channels) scale(data, target / top);
  return channels;
}

export function normalizeRms(channels: Channels, target: number, ceiling = 0.95): Channels {
  const level = rmsOf(channels);
  if (level < 1e-9) return channels;
  const gain = Math.min(target / level, ceiling / Math.max(1e-9, peakOf(channels)));
  for (const data of channels) scale(data, gain);
  return channels;
}

export function fade(data: Float32Array, gen: Gen, fadeIn: number, fadeOut: number): Float32Array {
  const rise = Math.round(fadeIn * gen.rate);
  const fall = Math.round(fadeOut * gen.rate);
  for (let index = 0; index < rise && index < data.length; index++) data[index] = (data[index] ?? 0) * (index / rise);
  for (let index = 0; index < fall && index < data.length; index++) {
    const at = data.length - 1 - index;
    data[at] = (data[at] ?? 0) * (index / fall);
  }
  return data;
}

export function trimChannels(channels: Channels, threshold = 0.0004): Channels {
  let end = 1;
  for (const data of channels) {
    let last = data.length;
    while (last > 1 && Math.abs(data[last - 1] ?? 0) < threshold) last--;
    end = Math.max(end, last);
  }
  return channels.map((data) => data.slice(0, Math.min(data.length, end + 64)));
}

export function loopify(channels: Channels, gen: Gen, overlap: number): Channels {
  const blend = Math.round(overlap * gen.rate);
  return channels.map((data) => {
    const length = data.length - blend;
    const out = data.slice(0, length);
    for (let index = 0; index < blend; index++) {
      const t = index / blend;
      const fadeIn = Math.sin((t * Math.PI) / 2);
      const fadeOut = Math.cos((t * Math.PI) / 2);
      out[index] = (data[index] ?? 0) * fadeIn + (data[length + index] ?? 0) * fadeOut;
    }
    return out;
  });
}

export function echoes(data: Float32Array, gen: Gen, taps: readonly (readonly [number, number])[], darken: number): Float32Array {
  const source = data.slice();
  for (const [delay, gain] of taps) {
    const copy = source.slice();
    if (darken > 0) lowpass(copy, gen, darken / (1 + delay * 8));
    mix(data, copy, gen, delay, gain);
  }
  return data;
}

export function tail(
  gen: Gen,
  duration: number,
  tau: number,
  cutoff: number,
  amplitude: number,
  color: 'white' | 'pink' = 'pink',
): Float32Array {
  const data = color === 'pink' ? pink(gen, duration, amplitude) : white(gen, duration, amplitude);
  decay(data, gen, 0.004, tau);
  return sweep(data, gen, 'lowpass', cutoff, cutoff * 0.25, duration, 0.6);
}
