import { runningAudio } from '../sound';
import { squareAudio } from './ambience';
import type { SimEvent } from './physics';

const MUTE_KEY = 'petanque.muted';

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
  if (next) stopSounds();

  try {
    localStorage.setItem(MUTE_KEY, next ? '1' : '0');
  } catch {
    return;
  }
}

let silenceSquare: (() => void) | undefined;
let rollBuffer: AudioBuffer | null = null;

export function startSounds(): void {
  const audio = ready();
  if (audio && master && compressor && !silenceSquare) silenceSquare = squareAudio(audio, master, compressor);
}

let context: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let rolling: { source: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
let silence: ReturnType<typeof setTimeout> | undefined;
let compressor: DynamicsCompressorNode | null = null;

function stopRolling(): void {
  clearTimeout(silence);
  silence = undefined;
  if (!rolling) return;
  rolling.source.stop();
  rolling.source.disconnect();
  rolling.filter.disconnect();
  rolling.gain.disconnect();
  rolling = null;
}

export function stopSounds(): void {
  stopRolling();
  silenceSquare?.();
  silenceSquare = undefined;
  rollBuffer = null;
  master?.disconnect();
  compressor?.disconnect();
  master = null;
  compressor = null;
  noise = null;
  context = null;
}

function ready(): AudioContext | null {
  if (muted || document.hidden) return null;
  const audio = runningAudio();
  if (!audio) return null;
  if (audio !== context) {
    stopSounds();
    context = audio;
    master = audio.createGain();
    master.gain.value = 0.9;
    compressor = audio.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.ratio.value = 4;
    master.connect(compressor).connect(audio.destination);
    noise = audio.createBuffer(1, audio.sampleRate * 0.5, audio.sampleRate);
    const data = noise.getChannelData(0);
    rollBuffer = audio.createBuffer(1, audio.sampleRate * 0.5, audio.sampleRate);
    const rumble = rollBuffer.getChannelData(0);
    let peak = 0;
    let brown = 0;
    for (let index = 0; index < data.length; index++) {
      const white = Math.random() * 2 - 1;
      brown = (brown + 0.04 * white) / 1.04;
      data[index] = white * 0.6 + brown * 2.4;
      peak = Math.random() < 130 / audio.sampleRate ? Math.random() ** 2 : peak * 0.989;
      rumble[index] = (white * 0.5 + brown * 3) * (0.31 + peak * 2.54);
    }
  }
  return audio;
}

const jitter = (amount: number): number => 1 + (Math.random() * 2 - 1) * amount;

function grains(audio: AudioContext, at: number, options: { count: number; spread: number; gain: number; frequency: number; q: number; length: number }): void {
  if (!master || !noise) return;
  for (let index = 0; index < options.count; index++) {
    const start = index === 0 ? at : at + Math.random() * options.spread;
    const source = audio.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = jitter(0.3);
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = options.frequency * jitter(0.45);
    filter.Q.value = options.q;
    const gain = audio.createGain();
    const level = options.gain * (0.4 + Math.random() * 0.6);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + options.length * jitter(0.4));
    source.connect(filter).connect(gain).connect(master);
    source.start(start, Math.random() * 0.25, options.length + 0.05);
  }
}

function ring(audio: AudioContext, at: number, partials: readonly (readonly [number, number, number])[], volume: number): void {
  if (!master) return;
  for (const [frequency, share, decay] of partials) {
    const oscillator = audio.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency * jitter(0.015);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * share), at + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    oscillator.connect(gain).connect(master);
    oscillator.start(at);
    oscillator.stop(at + decay + 0.03);
  }
}

const STEEL = [
  [873, 0.48, 0.094],
  [2310, 0.92, 0.29],
  [2364, 0.3, 0.157],
  [3710, 0.7, 0.22],
  [5480, 0.45, 0.14],
  [7920, 0.25, 0.08],
  [1240, 0.18, 0.12],
] as const;

const WOOD = [
  [1180, 1, 0.07],
  [2650, 0.45, 0.04],
  [640, 0.3, 0.05],
] as const;

function playClack(audio: AudioContext, at: number, speed: number): void {
  const volume = Math.min(0.42, 0.05 + speed * 0.06);
  ring(audio, at, STEEL, volume);
  grains(audio, at, { count: 2, spread: 0.003, gain: volume, frequency: 780, q: 1.25, length: 0.048 });
  grains(audio, at, { count: 2, spread: 0.004, gain: volume * 0.8, frequency: 4200, q: 0.8, length: 0.02 });
}

function playKnock(audio: AudioContext, at: number, speed: number): void {
  const volume = Math.min(0.3, 0.05 + speed * 0.05);
  ring(audio, at, WOOD, volume);
}

function playLand(audio: AudioContext, at: number, speed: number, jack: boolean): void {
  const volume = Math.min(0.5, (jack ? 0.03 : 0.07) + speed * (jack ? 0.012 : 0.035));
  grains(audio, at, {
    count: jack ? 5 : 12,
    spread: 0.05 + speed * 0.008,
    gain: volume,
    frequency: jack ? 2600 : 1500,
    q: 1.1,
    length: 0.035,
  });
  if (!jack)
    grains(audio, at + 0.015, {
      count: Math.min(8, Math.ceil(speed)),
      spread: 0.136,
      gain: volume * 0.64,
      frequency: 3820,
      q: 1.5,
      length: 0.022,
    });
  if (!jack) grains(audio, at, { count: 2, spread: 0.01, gain: volume * 1.1, frequency: 260, q: 0.7, length: 0.12 });
}

function playBoard(audio: AudioContext, at: number, speed: number): void {
  const volume = Math.min(0.4, 0.06 + speed * 0.05);
  ring(
    audio,
    at,
    [
      [210, 1, 0.16],
      [470, 0.5, 0.08],
    ],
    volume,
  );
  grains(audio, at, { count: 3, spread: 0.01, gain: volume * 0.6, frequency: 900, q: 0.9, length: 0.05 });
}

export function scheduleImpact(event: SimEvent, contact: number): void {
  const audio = ready();
  if (!audio) return;
  const latency = (audio.outputLatency || 0) + (audio.baseLatency || 0) - 0.012;
  const at = audio.currentTime + Math.max(0, (contact - performance.now()) / 1000 - latency);
  const speed = event.s / 100;
  if (event.k === 'land') playLand(audio, at, speed, event.id === 0);
  else if (event.k === 'hit') playClack(audio, at, speed);
  else if (event.k === 'wood') playKnock(audio, at, speed);
  else if (event.k === 'wall') playBoard(audio, at, speed);
}

export function roll(speed: number): void {
  const audio = speed > 0 ? ready() : context;
  if (!audio || !noise || !master) return;
  if (!rolling) {
    if (speed <= 0) return;
    const source = audio.createBufferSource();
    source.buffer = rollBuffer;
    source.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.value = 900;
    const gain = audio.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(master);
    source.start();
    rolling = { source, gain, filter };
  }
  if (speed <= 0) {
    if (silence !== undefined) return;
    silence = setTimeout(stopRolling, 300);
  } else if (silence !== undefined) {
    clearTimeout(silence);
    silence = undefined;
  }
  const level = muted ? 0 : Math.min(0.2, speed * 0.045);
  rolling.source.playbackRate.setTargetAtTime(0.48 + Math.min(6, speed) * 0.19, audio.currentTime, 0.055);
  rolling.gain.gain.setTargetAtTime(level, audio.currentTime, 0.05);
  rolling.filter.frequency.setTargetAtTime(500 + Math.min(6, speed) * 210, audio.currentTime, 0.08);
}

function chime(notes: readonly number[], step: number, volume: number): void {
  const audio = ready();
  if (!audio) return;
  const at = audio.currentTime + 0.01;
  notes.forEach((note, index) => {
    ring(
      audio,
      at + index * step,
      [
        [note, 1, 0.7],
        [note * 4, 0.18, 0.15],
      ],
      volume,
    );
  });
}

export function playTurn(): void {
  chime([659.25, 987.77], 0.1, 0.12);
}

export function playPoint(good: boolean): void {
  chime(good ? [523.25, 659.25, 783.99] : [587.33, 493.88], 0.1, 0.11);
}

export function playWin(win: boolean): void {
  chime(win ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 523.25, 440], win ? 0.12 : 0.15, 0.14);
}
