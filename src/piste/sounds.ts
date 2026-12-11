import { runningAudio } from '../sound';

type GameSound =
  | 'deal'
  | 'flip'
  | 'place'
  | 'turn'
  | 'myTurn'
  | 'tick'
  | 'phase'
  | 'vote'
  | 'thunk'
  | 'drumroll'
  | 'sweep'
  | 'caught'
  | 'slipped'
  | 'right'
  | 'wrong'
  | 'points'
  | 'win';

const MASTER_VOLUME = 0.55;

let master: { context: AudioContext; output: GainNode; noise: AudioBuffer } | null = null;

function setup(): { context: AudioContext; output: GainNode; noise: AudioBuffer } | null {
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

interface Tone {
  at: number;
  frequency: number;
  duration: number;
  volume: number;
  wave?: OscillatorType;
  slideTo?: number;
}

function tone(audio: { context: AudioContext; output: GainNode }, { at, frequency, duration, volume, wave = 'sine', slideTo }: Tone): void {
  const { context, output } = audio;
  const start = context.currentTime + at;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (slideTo !== undefined) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(output);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

function hiss(
  audio: { context: AudioContext; output: GainNode; noise: AudioBuffer },
  at: number,
  duration: number,
  from: number,
  to: number,
  volume: number,
): void {
  const { context, output, noise } = audio;
  const start = context.currentTime + at;
  const source = context.createBufferSource();
  source.buffer = noise;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.4;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + duration);
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(filter).connect(gain).connect(output);
  source.start(start, Math.random() * 0.4, duration + 0.05);
}

function chord(
  audio: { context: AudioContext; output: GainNode },
  at: number,
  notes: readonly number[],
  duration: number,
  volume: number,
  wave: OscillatorType = 'triangle',
): void {
  notes.forEach((frequency, index) => {
    tone(audio, { at: at + index * 0.07, frequency, duration, volume, wave });
  });
}

const played = new Set<string>();

export function playOnce(key: string, sound: GameSound, buzz = 0): void {
  if (played.has(key)) return;
  played.add(key);
  if (played.size > 400) played.delete(played.values().next().value ?? key);
  playSound(sound);
  if (buzz > 0 && typeof navigator.vibrate === 'function') navigator.vibrate(buzz);
}

export function playSound(sound: GameSound): void {
  const audio = setup();
  if (!audio) return;
  switch (sound) {
    case 'deal':
      for (let index = 0; index < 6; index++) hiss(audio, index * 0.08, 0.11, 2800, 900, 0.16);
      break;
    case 'flip':
      hiss(audio, 0, 0.22, 900, 3200, 0.16);
      tone(audio, { at: 0.08, frequency: 880, duration: 0.25, volume: 0.04 });
      break;
    case 'place':
      hiss(audio, 0, 0.09, 2400, 700, 0.2);
      tone(audio, { at: 0.02, frequency: 220, duration: 0.12, volume: 0.06, slideTo: 160 });
      break;
    case 'turn':
      tone(audio, { at: 0, frequency: 587.33, duration: 0.35, volume: 0.06 });
      tone(audio, { at: 0.09, frequency: 880, duration: 0.45, volume: 0.05 });
      break;
    case 'myTurn':
      chord(audio, 0, [440, 554.37, 659.25, 880], 0.7, 0.05);
      break;
    case 'tick':
      tone(audio, { at: 0, frequency: 1500, duration: 0.05, volume: 0.035, wave: 'square' });
      break;
    case 'phase':
      tone(audio, { at: 0, frequency: 220, duration: 1.1, volume: 0.07 });
      tone(audio, { at: 0, frequency: 330, duration: 0.9, volume: 0.03 });
      break;
    case 'vote':
      tone(audio, { at: 0, frequency: 420, duration: 0.09, volume: 0.07, wave: 'triangle', slideTo: 620 });
      break;
    case 'thunk':
      tone(audio, { at: 0, frequency: 180, duration: 0.16, volume: 0.12, slideTo: 90 });
      hiss(audio, 0, 0.06, 1800, 600, 0.06);
      break;
    case 'drumroll':
      for (let index = 0; index < 26; index++) hiss(audio, index * 0.085, 0.07, 1300, 700, 0.05 + index * 0.004);
      break;
    case 'sweep':
      tone(audio, { at: 0, frequency: 660, duration: 0.08, volume: 0.03, wave: 'triangle' });
      break;
    case 'caught':
      tone(audio, { at: 0, frequency: 146.83, duration: 0.9, volume: 0.08, wave: 'sawtooth', slideTo: 110 });
      chord(audio, 0.05, [293.66, 369.99, 440], 1.2, 0.04);
      break;
    case 'slipped':
      chord(audio, 0, [523.25, 739.99, 932.33, 1244.51], 1.4, 0.035, 'sine');
      hiss(audio, 0, 1.1, 3500, 9000, 0.03);
      break;
    case 'right':
      chord(audio, 0, [523.25, 659.25, 783.99, 1046.5, 1318.51], 1.4, 0.05);
      break;
    case 'wrong':
      tone(audio, { at: 0, frequency: 311.13, duration: 0.3, volume: 0.07, wave: 'triangle' });
      tone(audio, { at: 0.24, frequency: 233.08, duration: 0.6, volume: 0.07, wave: 'triangle' });
      break;
    case 'points':
      [659.25, 783.99, 987.77].forEach((frequency, index) => {
        tone(audio, { at: index * 0.08, frequency, duration: 0.3, volume: 0.05, wave: 'triangle' });
      });
      break;
    case 'win':
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        tone(audio, { at: index * 0.12, frequency, duration: 0.5, volume: 0.06, wave: 'triangle' });
      });
      chord(audio, 0.5, [523.25, 659.25, 783.99, 1046.5], 1.6, 0.04);
      break;
  }
}
