import { runningAudio } from '../sound';

export type ChessSound = 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'premove' | 'start' | 'end' | 'lowtime' | 'notify' | 'illegal';

const MASTER_VOLUME = 0.9;
const MODES = [
  { ratio: 1, decay: 0.05, gain: 0.5 },
  { ratio: 2.71, decay: 0.03, gain: 0.32 },
  { ratio: 5.43, decay: 0.018, gain: 0.18 },
  { ratio: 8.9, decay: 0.011, gain: 0.1 },
] as const;

let context: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

function ready(): AudioContext | null {
  const audio = runningAudio();
  if (!audio) return null;
  if (audio !== context) {
    context = audio;
    master = audio.createGain();
    master.gain.value = MASTER_VOLUME;
    const compressor = audio.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.ratio.value = 4;
    master.connect(compressor).connect(audio.destination);
    noise = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.5), audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
  }
  return audio;
}

const jitter = (amount: number): number => 1 + (Math.random() * 2 - 1) * amount;

function knock(audio: AudioContext, at: number, pitch: number, volume: number, brightness: number): void {
  if (!master || !noise) return;
  const source = audio.createBufferSource();
  source.buffer = noise;
  const click = audio.createBiquadFilter();
  click.type = 'bandpass';
  click.frequency.value = 2600 * brightness * jitter(0.08);
  click.Q.value = 0.9;
  const clickGain = audio.createGain();
  clickGain.gain.setValueAtTime(volume * 0.9 * brightness, at);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.012);
  source.connect(click).connect(clickGain).connect(master);
  source.start(at, Math.random() * 0.4, 0.03);
  const base = pitch * jitter(0.04);
  for (const mode of MODES) {
    const oscillator = audio.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(base * mode.ratio, at);
    oscillator.frequency.exponentialRampToValueAtTime(base * mode.ratio * 0.97, at + mode.decay * 3);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume * mode.gain, at + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + mode.decay * 4);
    oscillator.connect(gain).connect(master);
    oscillator.start(at);
    oscillator.stop(at + mode.decay * 4 + 0.02);
  }
  const thump = audio.createOscillator();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(150 * jitter(0.05), at);
  thump.frequency.exponentialRampToValueAtTime(90, at + 0.08);
  const thumpGain = audio.createGain();
  thumpGain.gain.setValueAtTime(0.0001, at);
  thumpGain.gain.exponentialRampToValueAtTime(volume * 0.45, at + 0.003);
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
  thump.connect(thumpGain).connect(master);
  thump.start(at);
  thump.stop(at + 0.1);
}

function bell(audio: AudioContext, at: number, frequency: number, volume: number, length: number): void {
  if (!master) return;
  for (const [ratio, share] of [
    [1, 1],
    [2.76, 0.35],
    [5.4, 0.12],
  ] as const) {
    const oscillator = audio.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency * ratio;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume * share, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length / ratio);
    oscillator.connect(gain).connect(master);
    oscillator.start(at);
    oscillator.stop(at + length + 0.05);
  }
}

function marimba(audio: AudioContext, at: number, frequency: number, volume: number): void {
  if (!master) return;
  for (const [ratio, share, decay] of [
    [1, 1, 0.7],
    [4, 0.25, 0.12],
    [10, 0.06, 0.05],
  ] as const) {
    const oscillator = audio.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency * ratio;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume * share, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    oscillator.connect(gain).connect(master);
    oscillator.start(at);
    oscillator.stop(at + decay + 0.05);
  }
}

function sweep(audio: AudioContext, at: number, from: number, to: number, length: number, volume: number): void {
  if (!master) return;
  const oscillator = audio.createOscillator();
  oscillator.type = 'triangle';
  oscillator.frequency.setValueAtTime(from, at);
  oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length + 0.08);
  oscillator.connect(gain).connect(master);
  oscillator.start(at);
  oscillator.stop(at + length + 0.1);
}

export function playChessSound(sound: ChessSound): void {
  const audio = ready();
  if (!audio) return;
  const now = audio.currentTime + 0.005;
  switch (sound) {
    case 'move':
      knock(audio, now, 520, 0.55, 1);
      return;
    case 'premove':
      knock(audio, now, 700, 0.32, 1.1);
      return;
    case 'capture':
      knock(audio, now, 760, 0.5, 1.35);
      knock(audio, now + 0.045, 480, 0.6, 1.05);
      return;
    case 'castle':
      knock(audio, now, 500, 0.5, 1);
      knock(audio, now + 0.12, 560, 0.5, 1);
      return;
    case 'check':
      knock(audio, now, 540, 0.55, 1.1);
      bell(audio, now + 0.03, 1318.5, 0.08, 0.45);
      return;
    case 'promote':
      knock(audio, now, 540, 0.5, 1);
      sweep(audio, now + 0.04, 660, 1320, 0.16, 0.06);
      bell(audio, now + 0.2, 1760, 0.05, 0.35);
      return;
    case 'start':
      marimba(audio, now, 659.25, 0.16);
      marimba(audio, now + 0.12, 987.77, 0.16);
      return;
    case 'end':
      marimba(audio, now, 783.99, 0.15);
      marimba(audio, now + 0.13, 659.25, 0.15);
      marimba(audio, now + 0.26, 523.25, 0.17);
      return;
    case 'lowtime':
      bell(audio, now, 1760, 0.06, 0.12);
      bell(audio, now + 0.16, 1760, 0.06, 0.12);
      return;
    case 'notify':
      marimba(audio, now, 880, 0.12);
      marimba(audio, now + 0.09, 1318.5, 0.12);
      return;
    case 'illegal':
      sweep(audio, now, 220, 140, 0.12, 0.08);
      return;
  }
}
