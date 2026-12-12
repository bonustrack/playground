import { bandpass, fade, highpass, lowpass, normalize, seconds, type Channels, type Gen } from '../dsp';

const tau = 2 * Math.PI;

export function impulse(gen: Gen, space: string): Channels {
  const yard = space === 'quay';
  const hall = space === 'hall';
  const length = hall ? 1.38 : yard ? 0.45 : 0.84;
  const delay = hall ? 0.045 : yard ? 0.109 : 0.025;
  return [0, 1].map((ear) => {
    const out = seconds(gen, length);
    let filtered = 0;
    let power = 0;
    for (let i = Math.round(delay * gen.rate); i < out.length; i++) {
      const decay = (i / gen.rate - delay) / length;
      filtered += (gen.rng() * 2 - 1 - filtered) * (0.55 - 0.5 * decay);
      const sample = filtered * Math.exp(-6.4 * decay) * (yard && gen.rng() < 0.91 ? 0 : 1);
      power += sample * sample;
      out[i] = sample;
    }
    const scale = 0.76 / Math.sqrt(Math.max(0.001, power));
    for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) * scale;
    for (let tap = 0; tap < 7; tap++) {
      const time = delay * (1 + 0.27 * tap) + 0.004 * gen.rng() + 0.001 * ear;
      out[Math.round(time * gen.rate)] = (tap % 2 ? -0.38 : 0.36) * Math.exp(-0.31 * tap);
    }
    return highpass(out, gen, yard ? 130 : 73);
  });
}

export function harborLoop(gen: Gen, layer: string): Channels {
  const sea = layer === 'tide';
  const wind = layer === 'wind';
  const duration = sea ? 5.3 : wind ? 6.4 : 3.5;
  return (wind ? [0, 1] : [0]).map((ear) => {
    const out = seconds(gen, duration);
    let bass = 0;
    let band = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / gen.rate;
      const u = t * tau / duration;
      const noise = gen.rng() * 2 - 1;
      bass += (noise - bass) * 0.036;
      band += (noise - band) * 0.28;
      if (wind) {
        const gust = 0.55 + 0.22 * Math.sin(u) + 0.18 * Math.sin(3 * u + ear * 0.5);
        out[i] = gust * (bass + 0.12 * band);
      } else if (sea) {
        const lap = Math.max(0, Math.sin(2 * u + 0.89 * Math.sin(u) + 0.22 * ear));
        const crest = Math.max(0, Math.sin(7 * u + 3 * Math.cos(3 * u)));
        out[i] = bass * (0.4 + lap) + (noise - band) * 0.078 * lap * crest + 0.16 * band * crest;
      } else {
        const beat = tau * 50 * t;
        out[i] = 0.19 * Math.sin(beat) + Math.sin(2 * beat + ear * 0.3) * 0.09 + bass * (0.5 + 0.23 * Math.sin(u));
      }
    }
    highpass(out, gen, wind ? 56 : 39);
    lowpass(out, gen, sea ? 4150 : wind ? 1060 : 440);
    return fade(out, gen, 0.09, 0.13);
  });
}

export function harborCall(gen: Gen, sound: string): Channels {
  const gull = sound === 'gull';
  const crane = sound === 'crane';
  const duration = gull ? 1.68 : crane ? 3.1 : 1.9;
  const out = seconds(gen, duration);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / gen.rate;
    const u = t / duration;
    const vibrato = Math.sin(39 * t);
    const noise = gen.rng() - 0.5;
    if (gull) {
      const note = (t % 0.68) / 0.68;
      phase += tau * (762 + 480 * Math.sin(Math.PI * (0.31 + note)) + 16 * vibrato) / gen.rate;
      const air = Math.sin(phase) + 0.26 * Math.sin(phase * 2) + 0.18 * noise;
      out[i] = air * Math.sin(Math.PI * Math.min(1, note * 1.65)) ** 2 * (1 - u);
    } else if (crane) {
      phase += tau * (78 + 20 * Math.sin(Math.PI * u)) / gen.rate;
      const bell = Math.sin(1162 * tau * t) + 0.46 * Math.sin(1749 * tau * t);
      out[i] = (Math.sin(phase) + 0.35 * Math.sin(phase * 3) + noise) * 0.19 + bell * Math.exp(-4 * (t % 1.31)) * 0.29;
    } else {
      phase += tau * (271 + 46 * Math.sin(7 * t) + 4 * vibrato + 29 * noise) / gen.rate;
      out[i] = (Math.sin(phase) + 0.26 * Math.sin(phase * 2.36) + 0.92 * noise) * (0.5 + 0.5 * vibrato);
    }
  }
  if (!crane) bandpass(out, gen, gull ? 1200 : 495, 0.78);
  return normalize([fade(out, gen, 0.095, duration * 0.38)], 0.67);
}
