import { runningAudio } from '../sound';

const MUTE_KEY = 'bataille.muted';

let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  try {
    localStorage.setItem(MUTE_KEY, next ? '1' : '0');
  } catch {
    return;
  }
}

let noise: AudioBuffer | null = null;

function context(): AudioContext | null {
  if (muted) return null;
  const audio = runningAudio();
  if (audio && !noise) {
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return audio;
}

interface Burst {
  duration: number;
  gain: number;
  type: BiquadFilterType;
  frequency: number;
  q?: number;
  sweep?: number;
  attack?: number;
}

function burst(audio: AudioContext, at: number, options: Burst): void {
  if (!noise) return;
  const source = audio.createBufferSource();
  source.buffer = noise;
  source.playbackRate.value = 0.85 + Math.random() * 0.3;
  const filter = audio.createBiquadFilter();
  filter.type = options.type;
  filter.frequency.setValueAtTime(options.frequency, at);
  if (options.sweep) filter.frequency.exponentialRampToValueAtTime(options.sweep, at + options.duration);
  filter.Q.value = options.q ?? 1;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(options.gain, at + (options.attack ?? 0.004));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + options.duration);
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(at, Math.random() * 0.5, options.duration + 0.05);
}

function tone(
  audio: AudioContext,
  at: number,
  frequency: number,
  duration: number,
  gain: number,
  type: OscillatorType = 'sine',
  drop = 1,
): void {
  const oscillator = audio.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  if (drop !== 1) oscillator.frequency.exponentialRampToValueAtTime(frequency * drop, at + duration);
  const envelope = audio.createGain();
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(gain, at + 0.005);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(envelope).connect(audio.destination);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.02);
}

export function playThrow(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  burst(audio, at, { duration: 0.09, gain: 0.16, type: 'bandpass', frequency: 3400, q: 0.8, sweep: 1300 });
  burst(audio, at + 0.11, { duration: 0.035, gain: 0.1, type: 'lowpass', frequency: 1400 });
}

export function playSlap(strength = 1): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  tone(audio, at, 150, 0.2, 0.55 * strength, 'sine', 0.38);
  tone(audio, at, 92, 0.16, 0.3 * strength, 'triangle', 0.6);
  burst(audio, at, { duration: 0.12, gain: 0.5 * strength, type: 'lowpass', frequency: 1100, sweep: 300, attack: 0.002 });
  burst(audio, at, { duration: 0.045, gain: 0.32 * strength, type: 'bandpass', frequency: 1900, q: 1.1, attack: 0.001 });
}

export function playSweep(cards: number): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  burst(audio, at, { duration: 0.32, gain: 0.14, type: 'lowpass', frequency: 3200, sweep: 700, attack: 0.03 });
  let time = at + 0.04;
  for (let i = 0; i < Math.min(8, 2 + Math.floor(cards / 4)); i++) {
    burst(audio, time, { duration: 0.025, gain: 0.05, type: 'bandpass', frequency: 3600 + Math.random() * 1500, q: 1.4 });
    time += 0.02 + Math.random() * 0.03;
  }
}

export function playBuzz(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  tone(audio, at, 196, 0.11, 0.09, 'square', 0.97);
  tone(audio, at + 0.13, 147, 0.16, 0.09, 'square', 0.95);
}

export function playHonour(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  tone(audio, at, 1318.5, 0.18, 0.035);
}

export function playShuffle(): void {
  const audio = context();
  if (!audio) return;
  let at = audio.currentTime;
  for (let i = 0; i < 18; i++) {
    burst(audio, at, { duration: 0.035, gain: 0.07, type: 'bandpass', frequency: 2600 + Math.random() * 1600, q: 1.3 });
    at += 0.026 + Math.random() * 0.02;
  }
}

export function playDeal(cards: number, spanSeconds: number): void {
  const audio = context();
  if (!audio) return;
  const start = audio.currentTime;
  const count = Math.min(cards, 26);
  for (let i = 0; i < count; i++) {
    burst(audio, start + (spanSeconds * i) / count, { duration: 0.04, gain: 0.08, type: 'bandpass', frequency: 3000, q: 0.9, sweep: 1500 });
  }
}

export function playWin(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  for (const [index, frequency] of [784, 987.8, 1174.7, 1568].entries()) tone(audio, at + index * 0.09, frequency, 0.55, 0.05);
}
