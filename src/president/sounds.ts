import { runningAudio } from '../sound';

const MUTE_KEY = 'president.muted';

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

export function context(): AudioContext | null {
  if (muted) return null;
  const audio = runningAudio();
  if (audio && !noise) {
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return audio;
}

export function burst(
  audio: AudioContext,
  at: number,
  options: { duration: number; gain: number; type: BiquadFilterType; frequency: number; q?: number; sweep?: number },
): void {
  if (!noise) return;
  const source = audio.createBufferSource();
  source.buffer = noise;
  source.playbackRate.value = 0.8 + Math.random() * 0.4;
  const filter = audio.createBiquadFilter();
  filter.type = options.type;
  filter.frequency.setValueAtTime(options.frequency, at);
  if (options.sweep) filter.frequency.exponentialRampToValueAtTime(options.sweep, at + options.duration);
  filter.Q.value = options.q ?? 1;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(options.gain, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + options.duration);
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(at, Math.random() * 0.5, options.duration + 0.05);
}

export function tone(audio: AudioContext, at: number, frequency: number, duration: number, gain: number, type: OscillatorType = 'sine', drop = 1): void {
  const oscillator = audio.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  if (drop !== 1) oscillator.frequency.exponentialRampToValueAtTime(frequency * drop, at + duration);
  const envelope = audio.createGain();
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(gain, at + 0.006);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(envelope).connect(audio.destination);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.02);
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

export function playDeal(count = 6): void {
  const audio = context();
  if (!audio) return;
  let at = audio.currentTime;
  for (let i = 0; i < count; i++) {
    burst(audio, at, { duration: 0.06, gain: 0.16, type: 'bandpass', frequency: 3000, q: 0.9, sweep: 1500 });
    at += 0.06 + Math.random() * 0.03;
  }
}

export function playThrow(cards = 1): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  for (let i = 0; i < cards; i++) {
    const start = at + i * 0.045;
    burst(audio, start, { duration: 0.09, gain: 0.2, type: 'bandpass', frequency: 2800, q: 0.8, sweep: 1200 });
    burst(audio, start + 0.07, { duration: 0.04, gain: 0.16, type: 'lowpass', frequency: 1100 });
  }
}

export function playTwo(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  burst(audio, at, { duration: 0.08, gain: 0.26, type: 'lowpass', frequency: 1800 });
  tone(audio, at, 180, 0.16, 0.22, 'sine', 0.6);
}

export function playPass(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  for (const offset of [0, 0.12]) {
    tone(audio, at + offset, 150, 0.09, 0.28, 'sine', 0.55);
    burst(audio, at + offset, { duration: 0.06, gain: 0.15, type: 'lowpass', frequency: 700 });
  }
}

export function playSweep(): void {
  const audio = context();
  if (!audio) return;
  burst(audio, audio.currentTime, { duration: 0.34, gain: 0.12, type: 'bandpass', frequency: 900, q: 0.7, sweep: 4200 });
}

export function playTurn(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  tone(audio, at, 1318.5, 0.28, 0.07);
  tone(audio, at + 0.11, 1975.5, 0.34, 0.06);
}

export function playOut(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  for (const [index, frequency] of [784, 1046.5, 1318.5].entries()) tone(audio, at + index * 0.08, frequency, 0.4, 0.05);
}

export function playRevolution(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  burst(audio, at, { duration: 0.6, gain: 0.12, type: 'lowpass', frequency: 260, sweep: 1800 });
  tone(audio, at, 110, 0.55, 0.14, 'sawtooth', 0.5);
  tone(audio, at + 0.05, 220, 0.5, 0.05, 'triangle', 2);
}

export function playFanfare(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  for (const [index, frequency] of [523.25, 659.25, 783.99, 1046.5].entries()) tone(audio, at + index * 0.11, frequency, 0.55, 0.06, 'triangle');
  tone(audio, at + 0.5, 1318.5, 0.8, 0.05, 'triangle');
}

export function playGift(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  burst(audio, at, { duration: 0.12, gain: 0.14, type: 'bandpass', frequency: 2200, q: 0.9, sweep: 3600 });
  tone(audio, at + 0.06, 880, 0.18, 0.04);
}
