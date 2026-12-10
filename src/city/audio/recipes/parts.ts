import { bandpass, between, burst, decay, type Gen, highpass, jitter, lowpass, mix, mode, modes, pink, shape, sweep, white } from '../dsp';

export function click(out: Float32Array, gen: Gen, at: number, size: number, amplitude: number): void {
  const transient = burst(gen, 0.008, 0.00004, 0.00035 + size * 0.0007);
  highpass(transient, gen, 2600 - size * 1700);
  mix(out, transient, gen, at, amplitude);
  const base = jitter(gen, 3300 - size * 2400, 0.08);
  modes(
    out,
    gen,
    at,
    [
      [base, 0.005 + size * 0.012, 1],
      [base * 1.53, 0.004 + size * 0.008, 0.7],
      [base * 2.24, 0.003 + size * 0.006, 0.5],
      [base * 3.08, 0.0025 + size * 0.004, 0.32],
      [base * 0.56, 0.007 + size * 0.02, size * 0.7],
    ],
    amplitude * 0.42,
    0.05,
  );
}

export function slide(out: Float32Array, gen: Gen, at: number, duration: number, amplitude: number, brightness = 1): void {
  const noise = white(gen, duration);
  bandpass(noise, gen, 2700 * brightness, 0.8);
  highpass(noise, gen, 800);
  let level = 0;
  for (let index = 0; index < noise.length; index++) {
    if (gen.rng() < 0.0035) level = 0.4 + gen.rng() * 0.6;
    level *= 0.9993;
    noise[index] = (noise[index] ?? 0) * (0.35 + level);
  }
  shape(noise, gen, [
    [0, 0],
    [duration * 0.18, 1],
    [duration * 0.7, 0.8],
    [duration, 0],
  ]);
  mix(out, noise, gen, at, amplitude);
}

export function thud(out: Float32Array, gen: Gen, at: number, frequency: number, tau: number, amplitude: number): void {
  mode(out, gen, at, frequency, tau, amplitude, 0.0012);
  const body = burst(gen, tau * 7, 0.0008, tau * 0.6, 'pink');
  lowpass(body, gen, frequency * 4.5);
  mix(out, body, gen, at, amplitude * 1.6);
}

export function rustle(out: Float32Array, gen: Gen, at: number, duration: number, amplitude: number, center = 2200): void {
  const noise = pink(gen, duration);
  bandpass(noise, gen, center, 0.6);
  let level = 0.5;
  for (let index = 0; index < noise.length; index++) {
    if (gen.rng() < 0.002) level = 0.3 + gen.rng() * 0.7;
    noise[index] = (noise[index] ?? 0) * level;
  }
  shape(noise, gen, [
    [0, 0],
    [duration * 0.35, 1],
    [duration, 0],
  ]);
  mix(out, noise, gen, at, amplitude * 3);
}

export function whoosh(out: Float32Array, gen: Gen, at: number, duration: number, from: number, to: number, amplitude: number): void {
  const noise = pink(gen, duration);
  sweep(noise, gen, 'bandpass', from, to, duration, 1.3);
  shape(noise, gen, [
    [0, 0],
    [duration * 0.55, 1],
    [duration, 0],
  ]);
  mix(out, noise, gen, at, amplitude * 4);
}

export function tinks(
  out: Float32Array,
  gen: Gen,
  at: number,
  partials: readonly (readonly [number, number, number])[],
  bounces: number,
  amplitude: number,
  firstGap: number,
): void {
  let time = at;
  let gap = firstGap;
  let level = amplitude;
  for (let bounce = 0; bounce < bounces; bounce++) {
    const transient = burst(gen, 0.004, 0.00003, 0.0003);
    highpass(transient, gen, 3000);
    mix(out, transient, gen, time, level * 0.6);
    modes(out, gen, time, partials, level, 0.04);
    time += gap * jitter(gen, 1, 0.15);
    gap *= between(gen, 0.55, 0.72);
    level *= between(gen, 0.45, 0.65);
  }
}

export function crunch(
  out: Float32Array,
  gen: Gen,
  at: number,
  duration: number,
  density: number,
  amplitude: number,
  center: number,
): void {
  const grit = white(gen, duration);
  let level = 0;
  const fall = Math.exp(-1 / (gen.rate * 0.0012));
  for (let index = 0; index < grit.length; index++) {
    if (gen.rng() < density / gen.rate) level = 0.4 + gen.rng() * 0.6;
    level *= fall;
    grit[index] = (grit[index] ?? 0) * level;
  }
  bandpass(grit, gen, center, 0.9);
  decay(grit, gen, duration * 0.12, duration * 0.35);
  mix(out, grit, gen, at, amplitude * 2.5);
}
