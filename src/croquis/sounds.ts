import { runningAudio } from '../sound';

export type CroquisSound = 'turn' | 'myTurn' | 'go' | 'correct' | 'other' | 'close' | 'tick' | 'time' | 'allFound' | 'spin' | 'land' | 'win' | 'send';

const MASTER_VOLUME = 0.5;

interface Audio {
  context: AudioContext;
  output: GainNode;
  noise: AudioBuffer;
}

let master: Audio | null = null;

function setup(): Audio | null {
  const context = runningAudio();
  if (!context) return null;
  if (master?.context === context) return master;
  const output = context.createGain();
  output.gain.value = MASTER_VOLUME;
  output.connect(context.destination);
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
  master = { context, output, noise };
  return master;
}

function tone(audio: Audio, at: number, frequency: number, duration: number, volume: number, wave: OscillatorType = 'sine', slideTo?: number): void {
  const { context, output } = audio;
  const start = context.currentTime + at;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (slideTo !== undefined) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(output);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

function hiss(audio: Audio, at: number, duration: number, from: number, to: number, volume: number): void {
  const { context, output, noise } = audio;
  const start = context.currentTime + at;
  const source = context.createBufferSource();
  source.buffer = noise;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + duration);
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(filter).connect(gain).connect(output);
  source.start(start, Math.random() * 0.4, duration + 0.05);
}

const played = new Set<string>();

export function playOnce(key: string, sound: CroquisSound, buzz = 0): void {
  if (played.has(key)) return;
  played.add(key);
  if (played.size > 400) played.delete(played.values().next().value ?? key);
  playSound(sound);
  if (buzz > 0 && typeof navigator.vibrate === 'function') navigator.vibrate(buzz);
}

export function playSound(sound: CroquisSound): void {
  const audio = setup();
  if (!audio) return;
  switch (sound) {
    case 'turn':
      tone(audio, 0, 587.33, 0.3, 0.06, 'triangle');
      tone(audio, 0.1, 880, 0.4, 0.05, 'triangle');
      break;
    case 'myTurn':
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        tone(audio, index * 0.08, frequency, 0.5, 0.055, 'triangle');
      });
      break;
    case 'go':
      hiss(audio, 0, 0.35, 600, 4200, 0.12);
      tone(audio, 0.05, 392, 0.25, 0.05, 'triangle', 784);
      break;
    case 'correct':
      [783.99, 987.77, 1174.66, 1567.98].forEach((frequency, index) => {
        tone(audio, index * 0.07, frequency, 0.55, 0.06, 'sine');
      });
      tone(audio, 0.28, 2093, 0.7, 0.025, 'sine');
      break;
    case 'other':
      tone(audio, 0, 1046.5, 0.35, 0.045, 'sine');
      tone(audio, 0.07, 1318.51, 0.45, 0.04, 'sine');
      break;
    case 'close':
      tone(audio, 0, 660, 0.12, 0.05, 'triangle');
      tone(audio, 0.13, 740, 0.16, 0.05, 'triangle');
      break;
    case 'tick':
      tone(audio, 0, 1700, 0.045, 0.04, 'square');
      break;
    case 'time':
      tone(audio, 0, 523.25, 0.25, 0.07, 'triangle');
      tone(audio, 0.18, 415.3, 0.25, 0.07, 'triangle');
      tone(audio, 0.36, 329.63, 0.6, 0.07, 'triangle');
      break;
    case 'allFound':
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((frequency, index) => {
        tone(audio, index * 0.06, frequency, 0.9, 0.045, 'triangle');
      });
      break;
    case 'spin':
      for (let index = 0; index < 14; index++) tone(audio, index * 0.06 + (index * index) / 500, 1400, 0.03, 0.03, 'square');
      break;
    case 'land':
      tone(audio, 0, 392, 0.5, 0.07, 'triangle');
      tone(audio, 0.06, 587.33, 0.6, 0.05, 'triangle');
      break;
    case 'win':
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        tone(audio, index * 0.12, frequency, 0.5, 0.06, 'triangle');
      });
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        tone(audio, 0.52 + index * 0.05, frequency, 1.6, 0.035, 'triangle');
      });
      break;
    case 'send':
      tone(audio, 0, 520, 0.07, 0.03, 'triangle', 760);
      break;
  }
}
