import { runningAudio } from '../sound';

const MUTE_KEY = 'poker.muted';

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

function burst(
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

function tone(audio: AudioContext, at: number, frequency: number, duration: number, gain: number, type: OscillatorType = 'sine', drop = 1): void {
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

function clack(audio: AudioContext, at: number, loudness: number): void {
  const pitch = 2600 + Math.random() * 1900;
  tone(audio, at, pitch, 0.045, 0.05 * loudness, 'triangle', 0.92);
  tone(audio, at, pitch * 1.48, 0.03, 0.025 * loudness, 'sine');
  burst(audio, at, { duration: 0.03, gain: 0.12 * loudness, type: 'bandpass', frequency: 5200, q: 1.4 });
}

export function playDeal(delay = 0): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime + delay;
  burst(audio, at, { duration: 0.07, gain: 0.22, type: 'bandpass', frequency: 3200, q: 0.9, sweep: 1400 });
  burst(audio, at + 0.055, { duration: 0.03, gain: 0.1, type: 'lowpass', frequency: 900 });
}

export function playFlip(delay = 0): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime + delay;
  burst(audio, at, { duration: 0.045, gain: 0.2, type: 'highpass', frequency: 2400 });
  burst(audio, at + 0.03, { duration: 0.05, gain: 0.12, type: 'bandpass', frequency: 1800, q: 1.2 });
}

export function playChips(count = 4, delay = 0): void {
  const audio = context();
  if (!audio) return;
  let at = audio.currentTime + delay;
  const clacks = Math.max(2, Math.min(14, count));
  for (let i = 0; i < clacks; i++) {
    clack(audio, at, 1 - i / (clacks * 1.6));
    at += 0.022 + Math.random() * 0.045;
  }
}

export function playKnock(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  for (const offset of [0, 0.13]) {
    tone(audio, at + offset, 150, 0.09, 0.32, 'sine', 0.55);
    burst(audio, at + offset, { duration: 0.06, gain: 0.18, type: 'lowpass', frequency: 700 });
  }
}

export function playFold(): void {
  const audio = context();
  if (!audio) return;
  burst(audio, audio.currentTime, { duration: 0.16, gain: 0.14, type: 'lowpass', frequency: 2600, sweep: 500 });
}

export function playAllIn(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  burst(audio, at, { duration: 0.55, gain: 0.12, type: 'lowpass', frequency: 300, sweep: 1600 });
  tone(audio, at, 110, 0.5, 0.12, 'sine', 0.7);
  let time = at + 0.05;
  for (let i = 0; i < 20; i++) {
    clack(audio, time, 0.9 - i / 30);
    time += 0.018 + Math.random() * 0.04;
  }
}

export function playTurn(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  tone(audio, at, 1318.5, 0.28, 0.07);
  tone(audio, at + 0.11, 1975.5, 0.34, 0.06);
}

export function playTick(): void {
  const audio = context();
  if (!audio) return;
  tone(audio, audio.currentTime, 1700, 0.05, 0.05, 'square', 0.8);
}

export function playWin(): void {
  const audio = context();
  if (!audio) return;
  const at = audio.currentTime;
  for (const [index, frequency] of [1046.5, 1318.5, 1568, 2093].entries()) tone(audio, at + index * 0.07, frequency, 0.5, 0.05);
  let time = at + 0.1;
  for (let i = 0; i < 12; i++) {
    clack(audio, time, 0.8);
    time += 0.03 + Math.random() * 0.05;
  }
}

export function playShuffle(): void {
  const audio = context();
  if (!audio) return;
  let at = audio.currentTime;
  for (let i = 0; i < 16; i++) {
    burst(audio, at, { duration: 0.035, gain: 0.07, type: 'bandpass', frequency: 2600 + Math.random() * 1600, q: 1.3 });
    at += 0.028 + Math.random() * 0.02;
  }
}
